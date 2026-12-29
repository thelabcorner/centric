package io.github.thelabcorner.centric;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.format.Style;
import net.kyori.adventure.text.format.TextDecoration;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Pixel-exact centering for Minecraft: Java Edition chat.
 *
 * <pre>{@code
 * player.sendMessage(Centric.center(component));
 * }</pre>
 *
 * The finished component is measured with the game's glyph widths, then padded with normal spaces
 * (4px) and 0-3 bold zero-width non-joiners (1px each), so any whole number of pixels is reachable
 * without a resource pack. Instances are immutable and thread-safe.
 */
public final class Centric {

    /** Width of the chat text area at the default "Chat Width" setting. */
    public static final int DEFAULT_CHAT_WIDTH = 320;

    private static final int SPACE_PX = 4;
    /** Zero-width when regular, so the bold offset alone makes it exactly 1px wide. */
    private static final String ONE_PIXEL = "\u200C";

    private static final Style PLAIN = Style.empty()
            .decoration(TextDecoration.BOLD, false)
            .decoration(TextDecoration.ITALIC, false)
            .decoration(TextDecoration.UNDERLINED, false)
            .decoration(TextDecoration.STRIKETHROUGH, false)
            .decoration(TextDecoration.OBFUSCATED, false);

    private static final Centric DEFAULTS = builder().build();

    private final int chatWidth;
    private final double target;
    private final boolean trim;

    private Centric(Builder builder) {
        this.chatWidth = builder.chatWidth;
        this.target = builder.target == null ? builder.chatWidth / 2.0 : builder.target;
        this.trim = builder.trim;
    }

    /** @return a builder with the vanilla defaults */
    public static Builder builder() {
        return new Builder();
    }

    /**
     * Centres a message with the default settings.
     *
     * @param message the parsed message
     * @return the padded message
     */
    public static Component center(Component message) {
        return DEFAULTS.apply(message);
    }

    /**
     * Invisible padding of an exact width.
     *
     * @param pixels width in GUI pixels; values below 1 give an empty component
     * @return the padding
     */
    public static Component padding(int pixels) {
        List<Component> parts = new ArrayList<>(2);
        addPadding(parts, pixels);
        return compose(parts);
    }

    /**
     * Centres every line of a message.
     *
     * <p>A message containing anything only the client can resolve (translations, key binds, scores,
     * selectors) is returned unchanged, because its width is unknown on the server.</p>
     *
     * @param message the parsed message
     * @return the padded message, or {@code message} itself if it cannot be measured
     */
    public Component apply(Component message) {
        Objects.requireNonNull(message, "message");
        List<List<Glyph>> lines = split(message);
        if (lines == null) {
            return message;
        }
        // A list rather than a TextComponent.Builder: build() has a different binary signature in
        // Adventure 4 and 5, and one jar has to run on both.
        List<Component> out = new ArrayList<>();
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) {
                out.add(Component.newline());
            }
            List<Glyph> line = lines.get(i);
            if (!line.isEmpty()) {
                addPadding(out, paddingFor(line));
                addRuns(out, line);
            }
        }
        return compose(out);
    }

    /**
     * Reports how each line would be laid out, without building anything.
     *
     * @param message the parsed message
     * @return one entry per line, or an empty list if the message cannot be measured
     */
    public List<Line> measure(Component message) {
        List<List<Glyph>> lines = split(Objects.requireNonNull(message, "message"));
        if (lines == null) {
            return List.of();
        }
        List<Line> result = new ArrayList<>(lines.size());
        for (List<Glyph> line : lines) {
            if (line.isEmpty()) {
                result.add(new Line(0, 0, 0));
                continue;
            }
            int padding = paddingFor(line);
            result.add(new Line(width(line), padding, padding + ink(line) / 2.0 - target));
        }
        return result;
    }

    /** Splits into lines of visible content. Null if the message cannot be measured. */
    private List<List<Glyph>> split(Component message) {
        List<Glyph> glyphs = new ArrayList<>();
        if (!flatten(message, Style.empty(), glyphs)) {
            return null;
        }
        List<List<Glyph>> lines = new ArrayList<>();
        int start = 0;
        for (int i = 0; i <= glyphs.size(); i++) {
            if (i < glyphs.size() && glyphs.get(i).codePoint() != '\n') {
                continue;
            }
            int from = start;
            int to = i;
            if (trim) {
                while (from < to && glyphs.get(from).blank()) {
                    from++;
                }
                while (to > from && glyphs.get(to - 1).blank()) {
                    to--;
                }
            }
            lines.add(glyphs.subList(from, to));
            start = i + 1;
        }
        return lines;
    }

    private int paddingFor(List<Glyph> line) {
        int padding = (int) Math.floor(target - ink(line) / 2.0 + 0.5);
        // Padding must never be what pushes a line over the edge and makes the client wrap it.
        return Math.max(0, Math.min(padding, (int) Math.floor(chatWidth - width(line))));
    }

    private static float width(List<Glyph> line) {
        float width = 0;
        for (Glyph glyph : line) {
            width += FontMetrics.advance(glyph.codePoint(), glyph.has(TextDecoration.BOLD));
        }
        return width;
    }

    /** A glyph's advance includes a 1px gap after it; an underline or strikethrough fills that gap. */
    private static float ink(List<Glyph> line) {
        return line.get(line.size() - 1).decorated() ? width(line) : width(line) - 1;
    }

    private static boolean flatten(Component component, Style inherited, List<Glyph> out) {
        if (!(component instanceof TextComponent text)) {
            return false;
        }
        Style style = component.style().merge(inherited, Style.Merge.Strategy.IF_ABSENT_ON_TARGET);
        text.content().codePoints().forEach(cp -> out.add(new Glyph(cp, style)));
        for (Component child : component.children()) {
            if (!flatten(child, style, out)) {
                return false;
            }
        }
        return true;
    }

    private static Component compose(List<Component> parts) {
        Component root = Component.empty();
        return root.children(parts);
    }

    private static void addPadding(List<Component> out, int pixels) {
        if (pixels >= SPACE_PX) {
            out.add(Component.text(" ".repeat(pixels / SPACE_PX), PLAIN));
        }
        if (pixels > 0 && pixels % SPACE_PX != 0) {
            out.add(Component.text(ONE_PIXEL.repeat(pixels % SPACE_PX), PLAIN.decoration(TextDecoration.BOLD, true)));
        }
    }

    private static void addRuns(List<Component> out, List<Glyph> line) {
        StringBuilder run = new StringBuilder();
        Style style = line.get(0).style();
        for (Glyph glyph : line) {
            if (!glyph.style().equals(style)) {
                out.add(Component.text(run.toString(), style));
                run.setLength(0);
                style = glyph.style();
            }
            run.appendCodePoint(glyph.codePoint());
        }
        out.add(Component.text(run.toString(), style));
    }

    private record Glyph(int codePoint, Style style) {
        boolean has(TextDecoration decoration) {
            return style.decoration(decoration) == TextDecoration.State.TRUE;
        }

        /** Underlines and strikethroughs are drawn across spaces, which makes them visible. */
        boolean decorated() {
            return has(TextDecoration.UNDERLINED) || has(TextDecoration.STRIKETHROUGH);
        }

        boolean blank() {
            return codePoint == ' ' && !decorated();
        }
    }

    /** Settings for a {@link Centric}. */
    public static final class Builder {
        private int chatWidth = DEFAULT_CHAT_WIDTH;
        private Double target;
        private boolean trim = true;

        private Builder() {}

        /**
         * @param pixels the chat width to assume; lines are never padded past it
         * @return this
         */
        public Builder chatWidth(int pixels) {
            if (pixels <= 0) {
                throw new IllegalArgumentException("chatWidth must be positive");
            }
            this.chatWidth = pixels;
            return this;
        }

        /**
         * @param pixels where to centre, from the left edge of the text; defaults to half the chat width
         * @return this
         */
        public Builder target(double pixels) {
            this.target = pixels;
            return this;
        }

        /**
         * @param trim whether invisible spaces at the ends of a line are dropped; defaults to true
         * @return this
         */
        public Builder trim(boolean trim) {
            this.trim = trim;
            return this;
        }

        /** @return the configured instance */
        public Centric build() {
            return new Centric(this);
        }
    }
}
