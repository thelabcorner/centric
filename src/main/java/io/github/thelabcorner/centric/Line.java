package io.github.thelabcorner.centric;

/**
 * How one line of a message will be laid out.
 *
 * @param width advance width of the visible content, in GUI pixels
 * @param padding pixels of padding placed in front of it
 * @param offset how far the centre of the visible ink lands from the target; negative is left
 */
public record Line(float width, int padding, double offset) {}
