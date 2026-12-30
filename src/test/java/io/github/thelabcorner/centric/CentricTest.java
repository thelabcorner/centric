package io.github.thelabcorner.centric;

import com.google.gson.Gson;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CentricTest {

    private record Run(String text, boolean bold, boolean underlined, boolean strikethrough) {}
    private record Expected(float width, int padding) {}
    private record Vector(String input, double target, int chatWidth, List<Run> runs, List<Expected> lines) {}

    private static Component component(List<Run> runs) {
        List<Component> parts = new ArrayList<>();
        for (Run run : runs) {
            Component part = Component.text(run.text());
            part = part.decoration(TextDecoration.BOLD, run.bold());
            part = part.decoration(TextDecoration.UNDERLINED, run.underlined());
            part = part.decoration(TextDecoration.STRIKETHROUGH, run.strikethrough());
            parts.add(part);
        }
        Component root = Component.empty();
        return root.children(parts);
    }

    private static String plain(Component component) {
        return PlainTextComponentSerializer.plainText().serialize(component);
    }

    private static int count(String text, char wanted) {
        return (int) text.chars().filter(c -> c == wanted).count();
    }

    /** The TypeScript implementation generated these; both must agree on every one. */
    @Test
    void agreesWithTheSharedVectors() throws IOException {
        String json = Files.readString(Path.of("spec/vectors.json"), StandardCharsets.UTF_8);
        Vector[] vectors = new Gson().fromJson(json, Vector[].class);
        assertTrue(vectors.length > 50);
        for (Vector v : vectors) {
            Centric centric = Centric.builder().chatWidth(v.chatWidth()).target(v.target()).build();
            List<Line> lines = centric.measure(component(v.runs()));
            assertEquals(v.lines(), lines.stream().map(l -> new Expected(l.width(), l.padding())).toList(),
                    v.input() + " @ " + v.target() + "/" + v.chatWidth());
        }
    }

    @Test
    void theBuiltPaddingIsTheMeasuredPadding() {
        for (int n = 1; n <= 40; n++) {
            Component message = Component.text("a" + "!".repeat(n));
            int expected = Centric.builder().build().measure(message).get(0).padding();
            String built = plain(Centric.center(message));
            assertEquals(expected, 4 * count(built, ' ') + count(built, '\u200C'));
        }
    }

    @Test
    void paddingIsExactAndNeverDecorated() {
        Component padding = Centric.padding(11);
        assertEquals("  \u200C\u200C\u200C", plain(padding));
        Component styled = Centric.center(Component.text("x").decoration(TextDecoration.STRIKETHROUGH, true));
        TextComponent first = (TextComponent) styled.children().get(0);
        assertEquals(TextDecoration.State.FALSE, first.decoration(TextDecoration.STRIKETHROUGH));
        assertEquals("", plain(Centric.padding(0)));
    }

    @Test
    void keepsEventsAndColour() {
        ClickEvent click = ClickEvent.runCommand("/spawn");
        Component centred = Centric.center(Component.text("spawn").clickEvent(click));
        assertTrue(centred.children().stream().anyMatch(c -> click.equals(c.clickEvent())));
    }

    @Test
    void trimmingCanBeTurnedOff() {
        Component message = Component.text("   x");
        assertEquals(plain(Centric.center(Component.text("x"))), plain(Centric.center(message)));
        assertTrue(plain(Centric.builder().trim(false).build().apply(message)).endsWith("   x"));
    }

    @Test
    void leavesClientResolvedTextAlone() {
        Component translated = Component.translatable("block.minecraft.stone");
        assertTrue(Centric.center(translated).children().contains(translated.style(net.kyori.adventure.text.format.Style.empty())));
        assertEquals(List.of(new Line(0, 0, 0, false)), Centric.builder().build().measure(translated));
    }
}
