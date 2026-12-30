package io.github.thelabcorner.centric;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.TranslatableComponent;
import net.kyori.adventure.text.format.Style;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/** Component to styled characters and back. */
final class Glyphs {

    private Glyphs() {}

    /**
     * Flattens a component, decoding legacy codes the way the client does (each text component on its
     * own, so a code never leaks into a sibling).
     *
     * @param render supplies measurable replacements for client-resolved components; may return null
     */
    static List<Glyph> flatten(Component component, Function<Component, Component> render) {
        List<Glyph> out = new ArrayList<>();
        flatten(component, Style.empty(), render, out, true);
        return out;
    }

    private static void flatten(Component component, Style inherited, Function<Component, Component> render,
                                List<Glyph> out, boolean mayRender) {
        Style style = component.style().merge(inherited, Style.Merge.Strategy.IF_ABSENT_ON_TARGET);
        if (component instanceof TextComponent text) {
            for (Legacy.Char c : Legacy.decode(text.content(), false).chars()) {
                out.add(new Glyph(c.codePoint(), c.state().applyTo(style)));
            }
        } else {
            Component bare = component.children(List.of());
            Component rendered = mayRender && render != null ? render.apply(bare) : null;
            if (rendered != null && rendered != bare) {
                // Rendered once only, so a renderer that returns client content cannot loop.
                flatten(rendered, style, render, out, false);
            } else {
                out.add(new Glyph(0, style, bare));
            }
        }
        for (Component child : component.children()) {
            flatten(child, style, render, out, mayRender);
        }
    }

    /** Appends one text component per run of equal style. */
    static void appendTo(List<Component> out, List<Glyph> glyphs) {
        StringBuilder run = new StringBuilder();
        Style style = null;
        for (Glyph glyph : glyphs) {
            if (run.length() > 0 && (glyph.opaque() != null || !glyph.style().equals(style))) {
                out.add(Component.text(run.toString(), style));
                run.setLength(0);
            }
            style = glyph.style();
            if (glyph.opaque() != null) {
                out.add(glyph.opaque().style(style));
            } else {
                run.appendCodePoint(glyph.codePoint());
            }
        }
        if (run.length() > 0) {
            out.add(Component.text(run.toString(), style));
        }
    }

    static Component compose(List<Component> parts) {
        Component root = Component.empty();
        return root.children(parts);
    }

    /** Client-resolved components may carry text of their own; translation arguments are the main case. */
    static Component mapArguments(Component component, Function<Component, Component> map) {
        if (!(component instanceof TranslatableComponent translatable) || translatable.arguments().isEmpty()) {
            return component;
        }
        List<Component> arguments = new ArrayList<>();
        translatable.arguments().forEach(argument -> arguments.add(map.apply(argument.asComponent())));
        return translatable.arguments(arguments);
    }
}
