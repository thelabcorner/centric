package io.github.thelabcorner.centric;

/**
 * The measured layout of one line, from {@link Centric#measure}.
 *
 * @param width      advance width of the visible content in GUI pixels, including the last glyph's gap
 * @param padding    pixels of padding {@link Centric} puts in front of it
 * @param offset     how far the line's ink centre ends up from the target; 0 for an empty line
 * @param measurable false if the line has content only the client can resolve; it is then left unpadded
 *                   and the other numbers are 0
 */
public record Line(float width, int padding, double offset, boolean measurable) {}
