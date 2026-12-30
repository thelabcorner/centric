package io.github.thelabcorner.centric;

import net.kyori.adventure.text.format.Style;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;

import java.util.ArrayList;
import java.util.List;

/**
 * Legacy formatting codes, applied as the client applies them: a colour clears every decoration,
 * {@code r} returns to the component's own style, and an unknown code is swallowed without effect.
 */
final class Legacy {

    private static final String COLOR_CODES = "0123456789abcdef";
    private static final int[] COLORS = {
        0x000000, 0x0000AA, 0x00AA00, 0x00AAAA, 0xAA0000, 0xAA00AA, 0xFFAA00, 0xAAAAAA,
        0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF,
    };
    private static final String DECORATION_CODES = "klmno";
    private static final TextDecoration[] DECORATIONS = {
        TextDecoration.OBFUSCATED, TextDecoration.BOLD, TextDecoration.STRIKETHROUGH,
        TextDecoration.UNDERLINED, TextDecoration.ITALIC,
    };

    /** What the codes seen so far do to an underlying style. {@code color == null}: no colour code yet. */
    record State(TextColor color, int decorations) {
        static final State NONE = new State(null, 0);

        Style applyTo(Style base) {
            if (color == null && decorations == 0) {
                return base;
            }
            Style style = color == null ? base : base.color(color);
            for (int i = 0; i < DECORATIONS.length; i++) {
                boolean on = (decorations & 1 << i) != 0;
                if (on || color != null) {
                    style = style.decoration(DECORATIONS[i], on);
                }
            }
            return style;
        }
    }

    /** A decoded character and the state it is drawn in. */
    record Char(int codePoint, State state) {}

    record Decoded(List<Char> chars, State end) {}

    private Legacy() {}

    /**
     * @param ampersand also accept {@code &} codes and {@code &#rrggbb}, as plugins write them in
     *                  configuration and placeholder values; the client itself only reads {@code §}
     */
    static Decoded decode(String text, boolean ampersand) {
        List<Char> chars = new ArrayList<>(text.length());
        State state = State.NONE;
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            if (ampersand && c == '&' && i + 1 < text.length()) {
                if (text.charAt(i + 1) == '#' && isHex(text, i + 2, 6)) {
                    state = new State(TextColor.color(Integer.parseInt(text.substring(i + 2, i + 8), 16)), 0);
                    i += 8;
                    continue;
                }
                // A lone ampersand is ordinary text ("Tom & Jerry"); only a real code is consumed.
                if (!isCode(text.charAt(i + 1))) {
                    chars.add(new Char(c, state));
                    i++;
                    continue;
                }
            } else if (c != '§') {
                int codePoint = text.codePointAt(i);
                chars.add(new Char(codePoint, state));
                i += Character.charCount(codePoint);
                continue;
            }
            if (i + 1 >= text.length()) {
                break; // the client drops a trailing section sign
            }
            char code = Character.toLowerCase(text.charAt(i + 1));
            String hex = code == 'x' ? spigotHex(text, i, c) : null;
            if (hex != null) {
                state = new State(TextColor.color(Integer.parseInt(hex, 16)), 0);
                i += 14;
                continue;
            }
            if (COLOR_CODES.indexOf(code) >= 0) {
                state = new State(TextColor.color(COLORS[COLOR_CODES.indexOf(code)]), 0);
            } else if (DECORATION_CODES.indexOf(code) >= 0) {
                state = new State(state.color(), state.decorations() | 1 << DECORATION_CODES.indexOf(code));
            } else if (code == 'r') {
                state = State.NONE;
            }
            i += 2;
        }
        return new Decoded(chars, state);
    }

    private static boolean isCode(char c) {
        char code = Character.toLowerCase(c);
        return code == 'r' || code == 'x' || COLOR_CODES.indexOf(code) >= 0 || DECORATION_CODES.indexOf(code) >= 0;
    }

    /** The six digits of {@code §x§r§r§g§g§b§b} starting at {@code start}, or null. */
    private static String spigotHex(String text, int start, char marker) {
        if (start + 14 > text.length()) {
            return null;
        }
        StringBuilder hex = new StringBuilder(6);
        for (int i = start + 2; i < start + 14; i += 2) {
            if (text.charAt(i) != marker || !isHex(text, i + 1, 1)) {
                return null;
            }
            hex.append(text.charAt(i + 1));
        }
        return hex.toString();
    }

    private static boolean isHex(String text, int from, int length) {
        if (from + length > text.length()) {
            return false;
        }
        for (int i = from; i < from + length; i++) {
            if (Character.digit(text.charAt(i), 16) < 0) {
                return false;
            }
        }
        return true;
    }
}
