package io.github.thelabcorner.centric;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.Style;
import net.kyori.adventure.text.format.TextDecoration;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;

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
 *
 * <p>Width depends on the final text, so placeholders are substituted before measuring: see
 * {@link Placeholders}. Legacy {@code §} codes in the text are read as the client reads them.</p>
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
    private final GlyphWidths widths;
    private final Function<Component, Component> render;

    private Centric(Builder builder) {
        this.chatWidth = builder.chatWidth;
        this.target = builder.target == null ? builder.chatWidth / 2.0 : builder.target;
        this.trim = builder.trim;
        this.widths = builder.widths;
        this.render = builder.render;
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
     * Substitutes placeholders and centres the result with the default settings.
     *
     * @param message      the parsed message
     * @param placeholders what to substitute, resolved for the player who will see it
     * @return the padded message
     */
    public static Component center(Component message, Placeholders placeholders) {
        return DEFAULTS.apply(message, placeholders);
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
        return Glyphs.compose(parts);
    }

    /**
     * Centres every line of a message.
     *
     * <p>A line containing something only the client can resolve (translations, key binds, scores,
     * selectors, NBT) is left unpadded, because its width is unknown on the server; the other lines are
     * still centred. See {@link Builder#renderClientContent}.</p>
     *
     * @param message the parsed message
     * @return the padded message
     */
    public Component apply(Component message) {
        return apply(message, Placeholders.none());
    }

    /**
     * Substitutes placeholders, then centres every line. Values may add lines and formatting.
     *
     * @param message      the parsed message
     * @param placeholders what to substitute, resolved for the player who will see it
     * @return the padded message
     */
    public Component apply(Component message, Placeholders placeholders) {
        // A list rather than a TextComponent.Builder: build() has a different binary signature in
        // Adventure 4 and 5, and one jar has to run on both.
        List<Component> out = new ArrayList<>();
        List<List<Glyph>> lines = split(message, placeholders);
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) {
                out.add(Component.newline());
            }
            List<Glyph> line = lines.get(i);
            if (!line.isEmpty()) {
                if (measurable(line)) {
                    addPadding(out, paddingFor(line));
                }
                Glyphs.appendTo(out, line);
            }
        }
        return Glyphs.compose(out);
    }

    /**
     * Reports how each line would be laid out, without building anything.
     *
     * @param message the parsed message
     * @return one entry per line
     */
    public List<Line> measure(Component message) {
        return measure(message, Placeholders.none());
    }

    /**
     * @param message      the parsed message
     * @param placeholders what to substitute first
     * @return one entry per line of the substituted message
     */
    public List<Line> measure(Component message, Placeholders placeholders) {
        List<List<Glyph>> lines = split(message, placeholders);
        List<Line> result = new ArrayList<>(lines.size());
        for (List<Glyph> line : lines) {
            if (line.isEmpty()) {
                result.add(new Line(0, 0, 0, true));
            } else if (!measurable(line)) {
                result.add(new Line(0, 0, 0, false));
            } else {
                int padding = paddingFor(line);
                result.add(new Line(width(line), padding, padding + ink(line) / 2.0 - target, true));
            }
        }
        return result;
    }

    /** Substitutes, then splits into lines of visible content. */
    private List<List<Glyph>> split(Component message, Placeholders placeholders) {
        Objects.requireNonNull(message, "message");
        List<Glyph> glyphs = placeholders.substitute(Glyphs.flatten(message, render));
        List<List<Glyph>> lines = new ArrayList<>();
        int start = 0;
        for (int i = 0; i <= glyphs.size(); i++) {
            if (i < glyphs.size() && (glyphs.get(i).opaque() != null || glyphs.get(i).codePoint() != '\n')) {
                continue;
            }
            int from = start;
            int to = i;
            if (trim && measurable(glyphs.subList(from, to))) {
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

    private static boolean measurable(List<Glyph> line) {
        return line.stream().allMatch(glyph -> glyph.opaque() == null);
    }

    private int paddingFor(List<Glyph> line) {
        int padding = (int) Math.floor(target - ink(line) / 2.0 + 0.5);
        // Padding must never be what pushes a line over the edge and makes the client wrap it.
        return Math.max(0, Math.min(padding, (int) Math.floor(chatWidth - width(line))));
    }

    private float width(List<Glyph> line) {
        float width = 0;
        for (Glyph glyph : line) {
            boolean bold = glyph.has(TextDecoration.BOLD);
            Float custom = widths == null ? null : widths.advance(glyph.codePoint(), glyph.style().font(), bold);
            width += custom != null ? custom : FontMetrics.advance(glyph.codePoint(), bold);
        }
        return width;
    }

    /** A glyph's advance includes a 1px gap after it; an underline or strikethrough fills that gap. */
    private float ink(List<Glyph> line) {
        return line.get(line.size() - 1).decorated() ? width(line) : width(line) - 1;
    }

    private static void addPadding(List<Component> out, int pixels) {
        if (pixels >= SPACE_PX) {
            out.add(Component.text(" ".repeat(pixels / SPACE_PX), PLAIN));
        }
        if (pixels > 0 && pixels % SPACE_PX != 0) {
            out.add(Component.text(ONE_PIXEL.repeat(pixels % SPACE_PX), PLAIN.decoration(TextDecoration.BOLD, true)));
        }
    }

    /** Settings for a {@link Centric}. */
    public static final class Builder {
        private int chatWidth = DEFAULT_CHAT_WIDTH;
        private Double target;
        private boolean trim = true;
        private GlyphWidths widths;
        private Function<Component, Component> render;

        private Builder() {}

        /**
         * @param widths widths for resource-pack glyphs and custom fonts
         * @return this
         */
        public Builder glyphWidths(GlyphWidths widths) {
            this.widths = widths;
            return this;
        }

        /**
         * Makes lines with client-resolved content measurable. The function gets each translatable, key
         * bind, score, selector or NBT component (without children) and returns what to send instead, or
         * null to keep it. For keys registered with Adventure's {@code GlobalTranslator}, render them for
         * the viewer's locale here.
         *
         * @param render the replacement function
         * @return this
         */
        public Builder renderClientContent(Function<Component, Component> render) {
            this.render = render;
            return this;
        }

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
