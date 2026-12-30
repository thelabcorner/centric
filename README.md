<p align="center">
  <img src="assets/hero.svg" alt="centric: ragged chat lines snapping to a shared centre" width="100%">
</p>

<p align="center"><strong>Pixel-exact centering for Minecraft: Java Edition chat. No resource pack.</strong></p>

<p align="center">
  <a href="https://thelabcorner.github.io/centric/"><strong>Open the playground →</strong></a>
  &nbsp;·&nbsp; <a href="#install">Install</a>
  &nbsp;·&nbsp; <a href="docs/placeholders.md">Placeholders</a>
  &nbsp;·&nbsp; <a href="docs/how-it-works.md">How it works</a>
</p>

<p align="center">
  <a href="https://github.com/thelabcorner/centric/actions/workflows/ci.yml"><img src="https://github.com/thelabcorner/centric/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://jitpack.io/#thelabcorner/centric"><img src="https://jitpack.io/v/thelabcorner/centric.svg" alt="JitPack"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-18181b" alt="MIT license"></a>
</p>

```java
player.sendMessage(Centric.center(component));
```

Most centering code counts 4px spaces against a hand-typed width table. centric measures the finished
component with the game's own glyph widths and pads it **to the pixel**, so a line is off by 0.5px at
most (the unavoidable half of an odd width).

## Playground

[![The playground preview](assets/preview.png)](https://thelabcorner.github.io/centric/)

Type MiniMessage or `&` codes, fill in sample placeholder values, and see the chat as the client draws it, with every padding pixel visible.
Compare against the common `CENTER_PX = 154` method, try a player's narrower chat, then copy the result
as `/tellraw`, MiniMessage or Java.

## Install

Java 17+ and Adventure 4.17 or newer. Paper and Velocity bundle it, so centric does not pull it in;
elsewhere, add `net.kyori:adventure-api` yourself. CI runs the library on Adventure 4 and 5.

```kotlin
repositories { maven("https://jitpack.io") }
dependencies { implementation("com.github.thelabcorner:centric:v1.1.0") }
```

```xml
<repository><id>jitpack.io</id><url>https://jitpack.io</url></repository>
<dependency>
  <groupId>com.github.thelabcorner</groupId>
  <artifactId>centric</artifactId>
  <version>v1.1.0</version>
</dependency>
```

A plugin must shade centric into its jar. Relocate `io.github.thelabcorner.centric` so two plugins can
carry different versions.

## Use

```java
Component message = MiniMessage.miniMessage().deserialize("<gold>Welcome, <white>Alex");
player.sendMessage(Centric.center(message));
```

### Placeholders

Hand them to centric so the *values* are measured, once per viewer:

```java
Placeholders papi = Placeholders.text(Placeholders.PERCENT,
        match -> PlaceholderAPI.setPlaceholders(viewer, match));
viewer.sendMessage(Centric.center(template, papi));
```

Values are never parsed as markup; their colour codes are honoured; placeholders split by gradients or
sitting in hover and click text are found. Details, MiniMessage, `§` codes, translations and resource-pack
glyphs: **[docs/placeholders.md](docs/placeholders.md)**.

### Options

```java
Centric centric = Centric.builder()
        .target(162)      // default: half the chat width
        .chatWidth(320)   // lines are never padded past this
        .trim(true)       // drop invisible spaces at the ends of each line
        .build();

centric.apply(message);                      // pad every line
List<Line> lines = centric.measure(message); // width, padding and offset per line
Component gap = Centric.padding(13);         // exactly 13 invisible pixels
FontMetrics.advance('W', false);             // one glyph's advance

// Also: .glyphWidths(...) for resource packs, .renderClientContent(...) for translations
```

Colours, decorations, hover and click events survive. Multi-line components are centred line by line.

## Limits

A server cannot see these, so no server-side method can account for them:

- the player's **Chat Width** setting, when narrower than you assume
- **Force Unicode Font**, and resource packs that replace the font
- **Bedrock** players (Geyser), whose client lays text out differently

Lines with client-resolved content (translations, key binds, scores, selectors) are left unpadded, and
resource-pack glyphs are measured as default-font ones, unless you
[tell centric what they are](docs/placeholders.md#client-resolved-components).

## Development

```sh
./gradlew test                          # library, on Adventure 4.17
./gradlew test -PruntimeAdventure=5.2.0 # the same classes, on Adventure 5

cd web && npm ci
npm test && npm run typecheck
npm run dev                             # playground on http://localhost:5175
```

The Java library and the TypeScript playground implement the algorithm separately and must agree on
every case in [`spec/vectors.json`](spec/vectors.json). Glyph data is generated from
[glyphbook](https://github.com/thelabcorner/glyphbook) by [`tools/generate-data.mts`](tools/generate-data.mts).

## Licence

MIT. Symbol bitmaps in the playground come from [GNU Unifont](web/public/UNIFONT-LICENSE.txt), under its
own licence. Bitmap font textures are fetched from Mojang at runtime and are not redistributed.

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
