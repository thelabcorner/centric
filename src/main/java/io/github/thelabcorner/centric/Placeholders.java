package io.github.thelabcorner.centric;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.Style;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Substitutes placeholders inside an already parsed component, for any placeholder system.
 *
 * <pre>{@code
 * Placeholders papi = Placeholders.text(Placeholders.PERCENT,
 *         placeholder -> PlaceholderAPI.setPlaceholders(player, placeholder));
 * player.sendMessage(Centric.center(template, papi));
 * }</pre>
 *
 * <ul>
 *   <li>Values are never parsed as markup, so a value cannot inject click or hover events.</li>
 *   <li>A placeholder split across components (by a gradient, for example) is still found.</li>
 *   <li>Hover text, click values and insertions are substituted too.</li>
 *   <li>Each distinct placeholder is resolved once per message, so text, hover and click agree.</li>
 *   <li>Values are not scanned again, and component values are inserted as they are.</li>
 * </ul>
 *
 * Instances are immutable. Resolve per viewer: the value, and therefore the width, can differ.
 */
public final class Placeholders {

    /**
     * {@code %name%} and {@code %identifier_parameters%}. Like PlaceholderAPI, spaces are only allowed after
     * the first underscore, so "50% off, 20% more" is left alone.
     */
    public static final Pattern PERCENT = Pattern.compile("%[^%\\s_]+(?:_[^%\\n]*)?%");

    /** The same grammar in braces, as used by PlaceholderAPI's bracket placeholders. */
    public static final Pattern BRACES = Pattern.compile("\\{[^{}\\s_]+(?:_[^{}\\n]*)?}");

    private static final Placeholders NONE = new Placeholders(List.of());

    private record Rule(Pattern pattern, Function<String, String> text, Function<String, Component> component) {}

    /** A resolved value: glyphs in the value's own terms, to be laid over the placeholder's style. */
    private record Value(List<Legacy.Char> chars, Legacy.State end, List<Glyph> fixed) {}

    /** A rule's answer for one match, kept for the length of one message. */
    private record Ask(int rule, String match) {}

    private final List<Rule> rules;

    private Placeholders(List<Rule> rules) {
        this.rules = rules;
    }

    /** @return a substitution that changes nothing */
    public static Placeholders none() {
        return NONE;
    }

    /**
     * Placeholders whose values are strings. {@code §} and {@code &} codes (including {@code &#rrggbb}) in a
     * value are honoured, and a colour left open carries on into the text after it, as it does when a plugin
     * substitutes into a legacy string. The value takes the style of the text it replaces.
     *
     * @param pattern  matches one whole placeholder
     * @param resolver receives the match; returns the value, or null or the match itself to leave it
     * @return the substitution
     */
    public static Placeholders text(Pattern pattern, UnaryOperator<String> resolver) {
        return new Placeholders(List.of(new Rule(Objects.requireNonNull(pattern), Objects.requireNonNull(resolver), null)));
    }

    /**
     * Placeholders whose values are components, for values with their own events, fonts or markup.
     *
     * @param pattern  matches one whole placeholder
     * @param resolver receives the match; returns the value, or null to leave it
     * @return the substitution
     */
    public static Placeholders components(Pattern pattern, Function<String, Component> resolver) {
        return new Placeholders(List.of(new Rule(Objects.requireNonNull(pattern), null, Objects.requireNonNull(resolver))));
    }

    /**
     * @param other consulted where this one does not resolve
     * @return both, applied in a single pass
     */
    public Placeholders and(Placeholders other) {
        List<Rule> all = new ArrayList<>(rules);
        all.addAll(other.rules);
        return new Placeholders(List.copyOf(all));
    }

    /**
     * Substitutes without centering, for titles, action bars, boss bars and the like.
     *
     * @param message the parsed message
     * @return the message with values substituted
     */
    public Component resolve(Component message) {
        return resolve(message, new HashMap<>());
    }

    private Component resolve(Component message, Map<Ask, Value> answers) {
        List<Component> out = new ArrayList<>();
        List<Glyph> glyphs = Glyphs.flatten(message, null);
        Glyphs.appendTo(out, rules.isEmpty() ? glyphs : substitute(glyphs, answers));
        return Glyphs.compose(out);
    }

    boolean isEmpty() {
        return rules.isEmpty();
    }

    List<Glyph> substitute(List<Glyph> template) {
        return rules.isEmpty() ? template : substitute(template, new HashMap<>());
    }

    private List<Glyph> substitute(List<Glyph> template, Map<Ask, Value> answers) {
        // Events first, and on the template only: values that are inserted afterwards are left as they are.
        // Neighbouring glyphs almost always share a style, so each distinct one is rewritten once.
        Map<Style, Style> styles = new HashMap<>();
        List<Glyph> in = new ArrayList<>(template.size());
        for (Glyph glyph : template) {
            Style style = styles.computeIfAbsent(glyph.style(), old -> substituteEvents(old, answers));
            Component opaque = glyph.opaque() == null ? null
                    : Glyphs.mapArguments(glyph.opaque(), argument -> resolve(argument, answers));
            in.add(new Glyph(glyph.codePoint(), style, opaque));
        }
        // The searchable text, and which glyph each of its chars came from.
        StringBuilder text = new StringBuilder();
        List<Integer> owners = new ArrayList<>();
        for (int i = 0; i < in.size(); i++) {
            Glyph glyph = in.get(i);
            int before = text.length();
            // Client-resolved content is a hard boundary no placeholder can span.
            text.appendCodePoint(glyph.opaque() == null ? glyph.codePoint() : '\n');
            for (int k = before; k < text.length(); k++) {
                owners.add(i);
            }
        }

        List<Glyph> out = new ArrayList<>(in.size());
        Matcher[] matchers = new Matcher[rules.size()];
        for (int i = 0; i < rules.size(); i++) {
            matchers[i] = rules.get(i).pattern().matcher(text);
        }
        Legacy.State carry = Legacy.State.NONE;
        Style carryStyle = null; // a value's open colour continues only through text styled like the placeholder
        int at = 0;
        while (at < text.length()) {
            Value value = null;
            int end = at;
            for (int i = 0; i < rules.size() && value == null; i++) {
                Matcher matcher = matchers[i].region(at, text.length());
                if (matcher.lookingAt() && matcher.end() > at) {
                    value = value(i, matcher.group(), answers);
                    end = matcher.end();
                }
            }
            Glyph first = in.get(owners.get(at));
            if (carryStyle != null && (!first.style().equals(carryStyle) || first.codePoint() == '\n')) {
                carry = Legacy.State.NONE;
                carryStyle = null;
            }
            if (value == null) {
                out.add(restyle(first, carry.applyTo(first.style())));
                at += Character.charCount(text.codePointAt(at));
                continue;
            }
            int from = owners.get(at);
            int length = owners.get(end - 1) - from + 1;
            if (value.fixed() != null) {
                for (Glyph glyph : value.fixed()) {
                    out.add(restyle(glyph, glyph.style().merge(first.style(), Style.Merge.Strategy.IF_ABSENT_ON_TARGET)));
                }
            } else {
                int size = value.chars().size();
                for (int i = 0; i < size; i++) {
                    // Spread the placeholder's styles over the value, so a gradient still sweeps across it.
                    Style base = carry.applyTo(in.get(from + (int) ((long) i * length / size)).style());
                    Legacy.Char c = value.chars().get(i);
                    out.add(new Glyph(c.codePoint(), c.state().applyTo(base)));
                }
                if (!value.end().equals(Legacy.State.NONE)) {
                    carry = value.end();
                    carryStyle = in.get(owners.get(end - 1)).style();
                }
            }
            at = end;
        }
        return out;
    }

    private Value value(int index, String match, Map<Ask, Value> answers) {
        Ask ask = new Ask(index, match);
        if (!answers.containsKey(ask)) { // not computeIfAbsent: "leave it alone" is cached as null
            answers.put(ask, value(rules.get(index), match));
        }
        return answers.get(ask);
    }

    private static Value value(Rule rule, String match) {
        if (rule.component() != null) {
            Component component = rule.component().apply(match);
            return component == null ? null : new Value(null, null, Glyphs.flatten(component, null));
        }
        String resolved = rule.text().apply(match);
        if (resolved == null || resolved.equals(match)) {
            return null;
        }
        Legacy.Decoded decoded = Legacy.decode(resolved, true);
        return new Value(decoded.chars(), decoded.end(), null);
    }

    private static Glyph restyle(Glyph glyph, Style style) {
        return new Glyph(glyph.codePoint(), style, glyph.opaque());
    }

    private Style substituteEvents(Style style, Map<Ask, Value> answers) {
        HoverEvent<?> hover = style.hoverEvent();
        if (hover != null && hover.value() instanceof Component shown) {
            style = style.hoverEvent(HoverEvent.showText(resolve(shown, answers)));
        }
        ClickEvent click = style.clickEvent();
        if (click != null) {
            String before = Clicks.text(click);
            if (before != null) {
                String after = plain(before, answers);
                if (!after.equals(before)) {
                    style = style.clickEvent(Clicks.with(click, after));
                }
            }
        }
        if (style.insertion() != null) {
            style = style.insertion(plain(style.insertion(), answers));
        }
        return style;
    }

    /** Substitution into a plain string: formatting is dropped, as it means nothing in a command or URL. */
    private String plain(String input, Map<Ask, Value> answers) {
        Matcher[] matchers = new Matcher[rules.size()];
        for (int i = 0; i < rules.size(); i++) {
            matchers[i] = rules.get(i).pattern().matcher(input);
        }
        StringBuilder out = new StringBuilder();
        int at = 0;
        while (at < input.length()) {
            Value value = null;
            int end = at;
            for (int i = 0; i < rules.size() && value == null; i++) {
                Matcher matcher = matchers[i].region(at, input.length());
                if (matcher.lookingAt() && matcher.end() > at) {
                    value = value(i, matcher.group(), answers);
                    end = matcher.end();
                }
            }
            if (value == null) {
                out.appendCodePoint(input.codePointAt(at));
                at += Character.charCount(input.codePointAt(at));
                continue;
            }
            if (value.fixed() != null) {
                value.fixed().forEach(glyph -> appendPlain(out, glyph.opaque() == null ? glyph.codePoint() : 0));
            } else {
                value.chars().forEach(c -> appendPlain(out, c.codePoint()));
            }
            at = end;
        }
        return out.toString();
    }

    private static void appendPlain(StringBuilder out, int codePoint) {
        if (codePoint != 0 && codePoint != '\n' && codePoint != '\r') {
            out.appendCodePoint(codePoint);
        }
    }
}
