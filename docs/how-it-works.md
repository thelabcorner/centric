# How it works

## Widths

Text is a cursor moving right. Each glyph moves it by its **advance**: its width plus a 1px gap in the
bitmap font (`i` is 2px, `l` 3px, most letters 6px). A space is 4px. Snippets that table visible widths
without the gap, or give every letter 5px, drift more the longer the line is.

**Bold** draws a glyph twice, shifted, and widens its advance by the bold offset: 1px in general and
0.5px for Unihex glyphs (the fallback for most symbols). Both values were read from the client's
`GlyphInfo` and `UnihexProvider` bytecode (26.4.1).

## One-pixel padding

The default font's `space` provider defines U+200C, the zero-width non-joiner, with advance 0. Bold
widens every glyph, including this one, so a bold U+200C is **1px** of nothing.

```
pad    = round(target - ink / 2)
spaces = pad / 4      normal spaces
rest   = pad % 4      bold U+200C
```

`ink` is the advance width minus the final glyph's trailing gap, unless an underline or strikethrough
fills that gap.

## What counts as blank

Spaces at the ends of a line are dropped before measuring, so hand-typed padding does not shift the
result. Underlined and struck-through spaces are visible, so they stay.

## The target

At the default settings the chat text area is 320px wide, so its middle is 160. The dark background
behind it is drawn slightly wider on the right, with its middle at 162. Use `target(162)` to centre on the
background instead.

## Check it in game

```
/tellraw @s ["|",{"text":"\u200c\u200c\u200c\u200c","bold":true},"|"]
/tellraw @s ["|",{"text":" ","bold":false},"|"]
```

The second bar must be at the same place in both lines.
