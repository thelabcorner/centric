package io.github.thelabcorner.centric;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.Style;
import net.kyori.adventure.text.format.TextDecoration;

/**
 * One drawn character and its fully inherited style. {@code opaque} is set instead of a code point for
 * content only the client can resolve (a translation, key bind, score, selector or NBT component).
 */
record Glyph(int codePoint, Style style, Component opaque) {

    Glyph(int codePoint, Style style) {
        this(codePoint, style, null);
    }

    boolean has(TextDecoration decoration) {
        return style.decoration(decoration) == TextDecoration.State.TRUE;
    }

    /** Underlines and strikethroughs are drawn across spaces, which makes them visible. */
    boolean decorated() {
        return has(TextDecoration.UNDERLINED) || has(TextDecoration.STRIKETHROUGH);
    }

    boolean blank() {
        // U+200C is this library's own 1px filler; trimming it makes centering twice a no-op.
        return opaque == null && (codePoint == ' ' || codePoint == '\u200C') && !decorated();
    }
}
