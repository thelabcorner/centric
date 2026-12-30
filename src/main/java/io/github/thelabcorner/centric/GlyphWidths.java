package io.github.thelabcorner.centric;

import net.kyori.adventure.key.Key;

/**
 * Widths of glyphs the default font table does not know: resource-pack icons, negative spaces and custom
 * fonts, as added by ItemsAdder, Oraxen, Nexo and the like.
 */
@FunctionalInterface
public interface GlyphWidths {

    /**
     * @param codePoint the character
     * @param font      the component's font, or null for the default font
     * @param bold      whether it is drawn bold
     * @return the advance in GUI pixels (negative for negative spaces), including any bold offset, or
     *         null to use the default font's width
     */
    Float advance(int codePoint, Key font, boolean bold);
}
