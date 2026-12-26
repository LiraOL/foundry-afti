# Créditos de Afti Tools

Código: hecho para este proyecto. Imágenes de interfaz: iconos de Font Awesome Free incluidos en Foundry VTT.

Portadas de la galería (`afti-gallery/assets/*.webp`): originales, dibujadas por código con `tools/covers.py` (formas geométricas, sin fuentes ni imágenes de terceros). Son parte del propio proyecto: no contienen material de terceros.

## Tak

[Tak](https://crabfragmentlabs.com/tak) es un juego de James Ernest y Patrick Rothfuss, publicado por Cheapass Games. `afti-tak` es una versión no oficial y gratuita, sin relación con ellos ni aprobada por ellos. No incluye nada de su material: el texto de las reglas está escrito para este módulo, y el tablero y las piezas se dibujan por código.

## Sonidos

Los sonidos de los eventos (`afti-core/sounds/*.wav`: campanilla, campana, gong, clic, piedra, dardo, magia y alarma) son originales: los genera por código `tools/effects.py`, sin grabaciones de terceros. También la pieza de Tak (`afti-tak/sounds/place.wav`). Los avisos de Wallet y Rep se sintetizan en el momento, sin archivos.

El resto viene de Freesound. Esos archivos se convirtieron a Ogg Opus (48 kHz) con las herramientas del propio proyecto (`tools/audio/`). Los originales están en Freesound con licencia CC0: no exigen atribución, pero se citan aquí por cortesía y para que se pueda comprobar el origen.

### afti-wweather

| Archivo | Uso | Original | Autor | Licencia | Procesado |
|---|---|---|---|---|---|
| `sounds/ambience.ogg` | Despejado, día (exterior) | [summer meadow with wind](https://freesound.org/people/Garuda1982/sounds/639459/) | Garuda1982 | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 20–84 s; bucle con fundido de 4 s; nivelado a −26 dBFS RMS |
| `sounds/ambience-night.ogg` | Despejado, noche (exterior) | [Ambiance_Nature_Night_Cricket_Calm_Loop_Stereo.wav](https://freesound.org/people/Nox_Sound/sounds/637083/) | Nox_Sound | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 3 s; nivelado a −28 dBFS RMS |
| `sounds/wind-soft.ogg` | Niebla (exterior) | [Looping Gentle Wind Ambience on an Open Desert Plain.wav](https://freesound.org/people/dhallcomposer/sounds/697217/) | dhallcomposer | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 4 s; nivelado a −26 dBFS RMS |
| `sounds/rain.ogg` | Lluvia (exterior) | [Slowly Raining Loop](https://freesound.org/people/unfa/sounds/177479/) | unfa | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 3 s; +28 dB y limitador suave |
| `sounds/storm.ogg` | Tormenta (exterior) | [Storm from balcony.wav](https://freesound.org/people/Monkey%20Pants/sounds/409392/) | Monkey Pants | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 0–64 s; bucle con fundido de 4 s; nivelado a −20 dBFS RMS |
| `sounds/wind.ogg` | Nieve (exterior) | [Wind__Artic__Cold.wav](https://freesound.org/people/cobratronik/sounds/117136/) | cobratronik | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 4 s; nivelado a −23 dBFS RMS |
| `sounds/thunder.ogg` | Trueno (exterior) | [Thunder 08](https://freesound.org/people/Emulius/sounds/744723/) | Emulius | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 0–18 s con salida de 4 s; pico a −1 dBFS |
| `sounds/ambience-in.ogg` | Despejado, día (interior) | [summer meadow with wind](https://freesound.org/people/Garuda1982/sounds/639459/) | Garuda1982 | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | como ambience.ogg + paso bajo 900 Hz («a través de la ventana»); −32 dBFS RMS |
| `sounds/ambience-night-in.ogg` | Despejado, noche (interior) | [Ambiance_Nature_Night_Cricket_Calm_Loop_Stereo.wav](https://freesound.org/people/Nox_Sound/sounds/637083/) | Nox_Sound | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | como ambience-night.ogg + paso bajo 2,5 kHz; −34 dBFS RMS |
| `sounds/wind-soft-in.ogg` | Niebla (interior) | [Low Wind Howling Indoor](https://freesound.org/people/Kinoton/sounds/815100/) | Kinoton | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 60–124 s; bucle con fundido de 4 s; −30 dBFS RMS |
| `sounds/rain-in.ogg` | Lluvia (interior) | [Rain from Indoors - Perfect loop](https://freesound.org/people/samesamesame/sounds/242889/) | samesamesame | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 1 s; −27 dBFS RMS |
| `sounds/storm-in.ogg` | Tormenta (interior) | [Storm from indoors.wav](https://freesound.org/people/Monkey%20Pants/sounds/409403/) | Monkey Pants | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 1–65 s; nivelado lento (±9 dB); bucle con fundido de 5 s; −28 dBFS RMS |
| `sounds/wind-in.ogg` | Nieve (interior) | [Strong Winds inside house 01](https://freesound.org/people/khenshom/sounds/623604/) | khenshom | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | bucle con fundido de 3 s; −27 dBFS RMS |
| `sounds/thunder-in.ogg` | Trueno (interior) | [Thunderstorm - Thunder recorded indoors](https://freesound.org/people/Borgory/sounds/800406/) | Borgory | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 36–56 s con salida de 5 s; −33 dBFS RMS |

### afti-callgm

| Archivo | Uso | Original | Autor | Licencia | Procesado |
|---|---|---|---|---|---|
| `sounds/call.ogg` | Aviso de llamada al GM | [Reception Bell](https://freesound.org/people/FlashTrauma/sounds/398281/) | FlashTrauma | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | tramo 0–3 s con salida de 1,2 s; pico a −1 dBFS |

### afti-talkto

| Archivo | Uso | Original | Autor | Licencia | Procesado |
|---|---|---|---|---|---|
| `sounds/blip-low.ogg` | Voz «pitido grave» | [blip1.wav](https://freesound.org/people/ipaghost/sounds/335769/) | ipaghost | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | mono; velocidad ×0,75 (más grave); pico a −4 dBFS |
| `sounds/blip-mid.ogg` | Voz «pitido medio» | [blip1.wav](https://freesound.org/people/ipaghost/sounds/335769/) | ipaghost | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | mono; pico a −4 dBFS |
| `sounds/blip-high.ogg` | Voz «pitido agudo» | [blip1.wav](https://freesound.org/people/ipaghost/sounds/335769/) | ipaghost | [CC0 1.0 (dominio público)](https://creativecommons.org/publicdomain/zero/1.0/) | mono; velocidad ×1,35 (más agudo); pico a −4 dBFS |
