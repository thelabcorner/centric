package io.github.thelabcorner.centric;

import java.io.DataInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Arrays;
import java.util.zip.GZIPInputStream;

/**
 * Glyph advances of Minecraft's vanilla default font, in GUI pixels, generated from the game's own
 * font providers. Resource packs and the client's "Force Unicode Font" option change these widths,
 * and a server can see neither.
 */
public final class FontMetrics {

    /** Advance of the box the client draws for a character no provider defines. */
    private static final int MISSING_ADVANCE = 6;

    private static final int[] FIRST;
    private static final int[] COUNT;
    private static final byte[] ADVANCE;
    private static final boolean[] UNIHEX;

    static {
        try (InputStream raw = FontMetrics.class.getResourceAsStream("widths.bin")) {
            if (raw == null) {
                throw new IllegalStateException("centric: widths.bin is missing from the jar");
            }
            byte[] data = new GZIPInputStream(raw).readAllBytes();
            int runs = data.length / 10;
            FIRST = new int[runs];
            COUNT = new int[runs];
            ADVANCE = new byte[runs];
            UNIHEX = new boolean[runs];
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(data));
            for (int i = 0; i < runs; i++) {
                FIRST[i] = in.readInt();
                COUNT[i] = in.readInt();
                ADVANCE[i] = in.readByte();
                UNIHEX[i] = in.readByte() != 0;
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private FontMetrics() {}

    /**
     * How far the cursor moves after drawing a character.
     *
     * @param codePoint the Unicode code point
     * @param bold whether it is drawn bold
     * @return the advance in GUI pixels
     */
    public static float advance(int codePoint, boolean bold) {
        int run = Arrays.binarySearch(FIRST, codePoint);
        if (run < 0) {
            run = -run - 2;
        }
        if (run < 0 || codePoint >= FIRST[run] + COUNT[run]) {
            return MISSING_ADVANCE + (bold ? 1 : 0);
        }
        // Bold redraws the glyph shifted right: by 1px, or by 0.5px for Unihex glyphs.
        float boldOffset = UNIHEX[run] ? 0.5f : 1f;
        return ADVANCE[run] + (bold ? boldOffset : 0f);
    }
}
