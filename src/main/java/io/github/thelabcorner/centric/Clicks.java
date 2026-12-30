package io.github.thelabcorner.centric;

import net.kyori.adventure.text.event.ClickEvent;

import java.lang.reflect.Method;

/**
 * Reads and rebuilds click events. Adventure 4 exposes the string as {@code value()} and Adventure 5 as a
 * payload, so reading goes through reflection; one jar has to run on both.
 */
final class Clicks {

    private Clicks() {}

    /** The click event's string, or null if it does not carry one. */
    static String text(ClickEvent click) {
        Object value = invoke(click, ClickEvent.class, "value");
        if (value == null) {
            Object payload = invoke(click, ClickEvent.class, "payload");
            value = payload == null ? null : invoke(payload, payload.getClass(), "value");
        }
        return value instanceof String string ? string : null;
    }

    /** The same kind of click event with another string; unknown kinds are returned as they were. */
    static ClickEvent with(ClickEvent click, String value) {
        // Compared with the factories' actions: the Action constants are not binary compatible across 4 and 5.
        Object action = click.action();
        if (action == ClickEvent.runCommand("x").action()) {
            return ClickEvent.runCommand(value);
        }
        if (action == ClickEvent.suggestCommand("x").action()) {
            return ClickEvent.suggestCommand(value);
        }
        if (action == ClickEvent.openUrl("https://example.com").action()) {
            return ClickEvent.openUrl(value);
        }
        if (action == ClickEvent.copyToClipboard("x").action()) {
            return ClickEvent.copyToClipboard(value);
        }
        return click;
    }

    private static Object invoke(Object target, Class<?> declaring, String name) {
        try {
            Method method = declaring.getMethod(name);
            if (!method.canAccess(target)) {
                method.setAccessible(true);
            }
            return method.invoke(target);
        } catch (ReflectiveOperationException | RuntimeException absent) {
            return null;
        }
    }
}
