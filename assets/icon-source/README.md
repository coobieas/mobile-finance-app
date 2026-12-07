# Исходники иконки

Иконка нарисована в SVG: белая тарелка с зелёным листом на зелёном фоне. PNG в `assets/images` получены из этих файлов отрисовкой в Chromium без фона:

| Файл                                     | Источник         | Размер, px |
| ---------------------------------------- | ---------------- | ---------- |
| `images/icon.png` (без прозрачности)     | `icon.svg`       | 1024       |
| `images/favicon.png`                     | `icon.svg`       | 48         |
| `images/android-icon-foreground.png`     | `foreground.svg` | 512        |
| `images/android-icon-background.png`     | `background.svg` | 512        |
| `images/android-icon-monochrome.png`     | `monochrome.svg` | 432        |
| `images/splash-icon.png`                 | `splash.svg`     | 300        |

Слой иконки iOS (`expo.icon/Assets/plate.svg`) — та же тарелка только из заливок, без обводок; цвет фона задан в `expo.icon/icon.json`. Монохромная версия (тарелка с вырезанными ободком и листом) идёт и на значок уведомлений Android.
