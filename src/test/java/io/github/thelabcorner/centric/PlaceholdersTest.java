package io.github.thelabcorner.centric;

import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PlaceholdersTest {

    private static final Centric CENTRIC = Centric.builder().build();

    private record Run(String text, boolean bold, boolean underlined, boolean strikethrough) {}
    private record Expected(float width, int padding, String text) {}
    private record Case(String input, Map<String, String> values, List<Run> runs, List<Expected> lines) {}

    /** The TypeScript implementation generated these; both must substitute and measure alike. */
    @Test
    void agreesWithTheSharedPlaceholderCases() throws java.io.IOException {
        String json = java.nio.file.Files.readString(java.nio.file.Path.of("spec/placeholders.json"));
        Case[] cases = new com.google.gson.Gson().fromJson(json, Case[].class);
        assertTrue(cases.length >= 10);
        for (Case c : cases) {
            Component template = Component.empty();
            for (Run run : c.runs()) {
                template = template.append(Component.text(run.text())
                        .decoration(TextDecoration.BOLD, run.bold())
                        .decoration(TextDecoration.UNDERLINED, run.underlined())
                        .decoration(TextDecoration.STRIKETHROUGH, run.strikethrough()));
            }
            Placeholders placeholders = values(c.values())
                    .and(Placeholders.text(Placeholders.BRACES, c.values()::get));
            List<Line> lines = CENTRIC.measure(template, placeholders);
            assertEquals(c.lines().stream().map(Expected::width).toList(), lines.stream().map(Line::width).toList(), c.input());
            assertEquals(c.lines().stream().map(Expected::padding).toList(), lines.stream().map(Line::padding).toList(), c.input());
            String built = PlainTextComponentSerializer.plainText().serialize(CENTRIC.apply(template, placeholders));
            String[] actual = built.split("\n", -1);
            for (int i = 0; i < c.lines().size(); i++) {
                assertEquals(c.lines().get(i).text().strip(), actual[i].replaceAll("^[ \u200C]+", "").strip(), c.input());
            }
        }
    }

    private static Placeholders values(Map<String, String> values) {
        return Placeholders.text(Placeholders.PERCENT, values::get);
    }

    private static String visible(Component component) {
        return PlainTextComponentSerializer.plainText().serialize(component).replaceAll("^[ \u200C]+", "");
    }

    /** Every text leaf, in order, without the padding. */
    private static List<TextComponent> leaves(Component component) {
        List<TextComponent> out = new ArrayList<>();
        for (Component child : component.children()) {
            TextComponent text = (TextComponent) child;
            if (!text.content().replace("\u200C", "").isBlank()) {
                out.add(text);
            }
        }
        return out;
    }

    private static boolean bold(Component component) {
        return component.decoration(TextDecoration.BOLD) == TextDecoration.State.TRUE;
    }

    @Test
    void theLineIsMeasuredWithTheValueNotTheName() {
        Component template = Component.text("Hi %p%");
        Line line = CENTRIC.measure(template, values(Map.of("%p%", "Alexandria"))).get(0);
        assertEquals(CENTRIC.measure(Component.text("Hi Alexandria")).get(0), line);
    }

    @Test
    void percentSignsInProseAreLeftAlone() {
        List<String> asked = new ArrayList<>();
        Component out = Placeholders.text(Placeholders.PERCENT, m -> {
            asked.add(m);
            return null;
        }).resolve(Component.text("50% off, 20% more %server_tps% %a_b c%"));
        assertEquals(List.of("%server_tps%", "%a_b c%"), asked);
        assertEquals("50% off, 20% more %server_tps% %a_b c%", visible(out));
    }

    @Test
    void aPlaceholderSplitByAGradientIsFoundAndKeepsTheSweep() {
        Component template = Component.empty();
        for (char c : "%p%".toCharArray()) {
            template = template.append(Component.text(c, TextColor.color(c)));
        }
        Component out = values(Map.of("%p%", "abcdef")).resolve(template);
        assertEquals("abcdef", visible(out));
        assertEquals(TextColor.color('%'), leaves(out).get(0).color());
        assertEquals(TextColor.color('p'), leaves(out).get(1).color());
    }

    @Test
    void valueColourCodesAreFormattingAndCarryOnLikeALegacyString() {
        Component out = values(Map.of("%rank%", "&c&l[VIP] ")).resolve(Component.text("%rank%Alex"));
        assertEquals("[VIP] Alex", visible(out));
        assertEquals(NamedTextColor.RED.value(), leaves(out).get(0).color().value());
        assertTrue(leaves(out).stream().allMatch(PlaceholdersTest::bold));
        assertEquals(CENTRIC.measure(Component.text("[VIP] Alex").decorate(TextDecoration.BOLD)).get(0),
                CENTRIC.measure(Component.text("%rank%Alex"), values(Map.of("%rank%", "&c&l[VIP] "))).get(0));
    }

    @Test
    void anOpenColourStopsWhereTheTemplateChangesStyle() {
        Component template = Component.empty()
                .append(Component.text("%rank%"))
                .append(Component.text(" Alex", NamedTextColor.WHITE));
        Component out = values(Map.of("%rank%", "&cAdmin")).resolve(template);
        assertEquals(NamedTextColor.WHITE, leaves(out).get(1).color());
    }

    @Test
    void everyHexSpellingIsAColourNotText() {
        for (String value : List.of("&#ff8800x", "§x§f§f§8§8§0§0x", "&x&f&f&8&8&0&0x")) {
            Component out = values(Map.of("%v%", value)).resolve(Component.text("%v%"));
            assertEquals("x", visible(out), value);
            assertEquals(TextColor.color(0xff8800), leaves(out).get(0).color(), value);
        }
    }

    @Test
    void aLoneAmpersandIsText() {
        assertEquals("Tom & Jerry &", visible(values(Map.of("%v%", "Tom & Jerry &")).resolve(Component.text("%v%"))));
    }

    @Test
    void sectionCodesInTheMessageAreReadAsTheClientReadsThem() {
        Component literal = Component.text("§lab§r cd§zef§").decorate(TextDecoration.ITALIC);
        Component out = Centric.center(literal);
        assertEquals("ab cdef", visible(out));
        assertTrue(bold(leaves(out).get(0)));
        assertFalse(bold(leaves(out).get(1)));
        // A colour clears the component's own decorations too.
        Component reset = Centric.center(Component.text("§ax").decorate(TextDecoration.BOLD));
        assertFalse(bold(leaves(reset).get(0)));
    }

    @Test
    void valuesAreNeverMarkupAndNeverScannedAgain() {
        String hostile = "<click:run_command:'/op me'>%p%</click>";
        Component out = values(Map.of("%p%", hostile)).resolve(Component.text("%p%"));
        assertEquals(hostile, visible(out));
        assertTrue(leaves(out).stream().allMatch(c -> c.clickEvent() == null));
    }

    @Test
    void hoverClickAndInsertionAreSubstituted() {
        Component template = Component.text("msg")
                .hoverEvent(HoverEvent.showText(Component.text("Message %p%")))
                .clickEvent(ClickEvent.suggestCommand("/msg %p% "))
                .insertion("%p%");
        Component leaf = leaves(values(Map.of("%p%", "&cAlex")).resolve(template)).get(0);
        assertEquals("Message Alex", visible((Component) leaf.hoverEvent().value()));
        assertEquals(ClickEvent.suggestCommand("/msg Alex "), leaf.clickEvent());
        assertEquals("Alex", leaf.insertion());
    }

    @Test
    void aValueCanAddLinesAndEachIsCentred() {
        List<Line> lines = CENTRIC.measure(Component.text("%motd%"), values(Map.of("%motd%", "one\nthree")));
        assertEquals(2, lines.size());
        assertEquals(CENTRIC.measure(Component.text("three")).get(0), lines.get(1));
    }

    @Test
    void componentValuesKeepTheirOwnStyleAndEvents() {
        Component value = Component.text("site", NamedTextColor.AQUA).clickEvent(ClickEvent.openUrl("https://example.com"));
        Component out = Placeholders.components(Placeholders.BRACES, m -> m.equals("{link}") ? value : null)
                .resolve(Component.text("see {link} {other}").color(NamedTextColor.GRAY));
        assertEquals("see site {other}", visible(out));
        assertEquals(NamedTextColor.AQUA, leaves(out).get(1).color());
        assertEquals(value.clickEvent(), leaves(out).get(1).clickEvent());
    }

    @Test
    void rulesCombineInOnePass() {
        Placeholders both = Placeholders.text(Placeholders.PERCENT, m -> "{b}")
                .and(Placeholders.text(Placeholders.BRACES, m -> "B"));
        assertEquals("{b} B", visible(both.resolve(Component.text("%a% {b}"))));
    }

    @Test
    void aClientResolvedLineIsLeftAloneAndTheRestStillCentre() {
        Component message = Component.text("Title\nPress ")
                .append(Component.keybind("key.jump"))
                .append(Component.text("\nEnd"));
        List<Line> lines = CENTRIC.measure(message);
        assertEquals(List.of(true, false, true), lines.stream().map(Line::measurable).toList());
        Component out = Centric.center(message);
        String text = PlainTextComponentSerializer.plainText().serialize(out);
        assertTrue(text.split("\n")[1].startsWith("Press "));
        assertTrue(text.split("\n")[2].startsWith(" "));
        assertTrue(out.children().stream().anyMatch(c -> c instanceof net.kyori.adventure.text.KeybindComponent));
    }

    @Test
    void translationArgumentsAreSubstitutedAndCanBeRendered() {
        Component message = Component.translatable("chat.type.text", Component.text("%p%"));
        Component out = values(Map.of("%p%", "Alex")).resolve(message);
        net.kyori.adventure.text.TranslatableComponent kept =
                (net.kyori.adventure.text.TranslatableComponent) out.children().get(0);
        assertEquals("Alex", visible(kept.arguments().get(0).asComponent()));
        Centric rendering = Centric.builder().renderClientContent(c -> Component.text("Stone")).build();
        assertEquals(CENTRIC.measure(Component.text("Stone")).get(0),
                rendering.measure(Component.translatable("block.minecraft.stone")).get(0));
    }

    @Test
    void customGlyphWidthsAndNegativeSpacesAreUsed() {
        Key icons = Key.key("pack", "icons");
        Centric custom = Centric.builder().glyphWidths((cp, font, bold) ->
                icons.equals(font) ? (cp == '\uE000' ? 32f : cp == '\uF801' ? -8f : null) : null).build();
        Line line = custom.measure(Component.text("\uE000\uF801").font(icons)).get(0);
        assertEquals(24, line.width());
        assertNull(Component.text("x").font());
    }

    @Test
    void eachPlaceholderIsResolvedOncePerMessage() {
        List<String> asked = new ArrayList<>();
        Placeholders counting = Placeholders.text(Placeholders.PERCENT, m -> {
            asked.add(m);
            return "value" + asked.size();
        });
        Component template = Component.text("%p% and again %p%, a long line of text")
                .hoverEvent(HoverEvent.showText(Component.text("%p%")))
                .clickEvent(ClickEvent.runCommand("/x %p%"));
        Component out = counting.resolve(template);
        assertEquals(List.of("%p%"), asked);
        assertTrue(visible(out).startsWith("value1 and again value1"));
    }

    @Test
    void clickValuesAreNotScannedAgainByALaterRule() {
        Placeholders both = Placeholders.text(Placeholders.PERCENT, m -> "{secret}")
                .and(Placeholders.text(Placeholders.BRACES, m -> "leaked"));
        Component out = both.resolve(Component.text("x").clickEvent(ClickEvent.copyToClipboard("%nick% {b}")));
        assertEquals(ClickEvent.copyToClipboard("{secret} leaked"), leaves(out).get(0).clickEvent());
    }

    @Test
    void componentValuesAreNotSubstitutedInto() {
        Component value = Component.text("v").clickEvent(ClickEvent.runCommand("/say %p%"));
        Component out = Placeholders.components(Placeholders.PERCENT, m -> value).resolve(Component.text("%p%"));
        assertEquals(value.clickEvent(), leaves(out).get(0).clickEvent());
    }

    @Test
    void centringTwiceChangesNothing() {
        for (int n = 1; n <= 12; n++) {
            Component once = Centric.center(Component.text("a" + "!".repeat(n)));
            assertEquals(once, Centric.center(once));
        }
    }

    @Test
    void anUnmeasurableLineIsNotEvenTrimmed() {
        Component message = Component.text("   Press ").append(Component.keybind("key.jump"));
        assertTrue(PlainTextComponentSerializer.plainText().serialize(Centric.center(message)).startsWith("   Press "));
    }
}
