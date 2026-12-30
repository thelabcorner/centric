# Placeholders, colour codes and markup

Width depends on the text a player actually sees, so the order is always:

**parse markup → substitute placeholders → measure and pad → send**, once per viewer.

## PlaceholderAPI

centric has no PlaceholderAPI dependency; you give it the lookup.

```java
Component template = MiniMessage.miniMessage().deserialize("<gray>Welcome, %player_name%! %vault_rank%");

for (Player viewer : Bukkit.getOnlinePlayers()) {
    Placeholders papi = Placeholders.text(Placeholders.PERCENT,
            match -> PlaceholderAPI.setPlaceholders(viewer, match));
    viewer.sendMessage(Centric.center(template, papi));
}
```

| Kind | Pattern | Lookup |
|---|---|---|
| `%identifier_params%` | `Placeholders.PERCENT` | `PlaceholderAPI.setPlaceholders(player, m)` |
| `{identifier_params}` | `Placeholders.BRACES` | `PlaceholderAPI.setBracketPlaceholders(player, m)` |
| `%rel_...%` | `Placeholders.PERCENT` | `PlaceholderAPI.setRelationalPlaceholders(subject, viewer, PlaceholderAPI.setPlaceholders(subject, m))` |

Combine rules with `and`; the first that resolves wins:

```java
Placeholders all = Placeholders.text(Pattern.compile("%player%"), m -> player.getName()).and(papi);
```

Many expansions must be called on the server thread. centric itself is thread-safe.

## What substitution does

- **Parses nothing as markup.** A nickname containing `<click:run_command:'/op me'>` is shown as that text.
  Do not call `setPlaceholders` on a MiniMessage string *before* deserializing it: that is how values become
  clickable commands.
- **Honours colour codes in values:** `&c`, `§c`, `&#ff8800`, `§x§f§f§8§8§0§0`. As in a legacy string, an open
  colour carries on into the following text, until the template itself changes style. A colour clears bold,
  which changes the width, and centric accounts for that.
- **Keeps the template's style:** a placeholder inside a gradient, split into one component per character, is
  still found, and the value takes the gradient.
- **Reaches hover text, click commands and URLs, insertions and translation arguments.** Click values and
  insertions receive the value as plain text.
- **Asks once** per distinct placeholder per message, and never scans a value again.
- **Leaves unknown placeholders** as written, and measures them as written. `50% off` is not a placeholder.
- A value containing a newline makes two lines, each centred.

A value that goes into `run_command` becomes part of the command the *clicker* runs. Keep the command name in
the template, and be as careful with player-controlled values there as anywhere else.

## Values with markup of their own

If you trust a value and want it parsed, or it needs events or a font, return a component:

```java
Placeholders prefixes = Placeholders.components(Pattern.compile("%vault_prefix%"),
        m -> MiniMessage.miniMessage().deserialize(PlaceholderAPI.setPlaceholders(player, m)));
```

MiniMessage rejects `§` codes, so use this only for values that are MiniMessage.

## MiniMessage and legacy text

centric takes a `Component` and never parses strings.

| Source | What to do |
|---|---|
| MiniMessage, including gradients, rainbow, custom tags, `TagResolver`s and MiniPlaceholders | `miniMessage().deserialize(...)`, then centre |
| `&` codes in your configuration | `LegacyComponentSerializer.legacyAmpersand().deserialize(...)`, then centre |
| `§` codes already inside a component | Nothing: centric reads them as the client does |

Titles, action bars and boss bars are centred by the client. Use `placeholders.resolve(component)` there.

## Client-resolved components

Translations, key binds, scores, selectors and NBT components are filled in by the client, so their width is
unknown. Their line is left exactly as it was; other lines are still centred. If you know what they will say:

```java
Centric centric = Centric.builder()
        .renderClientContent(c -> c instanceof TranslatableComponent t
                ? GlobalTranslator.render(t, viewer.locale())
                : null)
        .build();
```

Whatever the function returns is what gets sent.

## Resource packs: ItemsAdder, Oraxen, Nexo and custom fonts

Icon glyphs and negative spaces have widths only the pack knows. Supply them:

```java
Centric centric = Centric.builder()
        .glyphWidths((codePoint, font, bold) -> myPackWidths.get(codePoint)) // null: use the default font
        .build();
```

The number is the full advance in GUI pixels (negative for negative spaces), including any bold offset.
Without it such glyphs are measured with default-font widths, and the line will be off.

## What no server-side code can handle

Plugins that rewrite text after you send it (packet-level placeholder replacement), and anything that edits the
component after centering, such as `replaceText`. Substitute first.
