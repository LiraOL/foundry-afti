# Estado del proyecto

Fecha: 2026-12-06 · Versión 0.1.2 publicada (las rondas 2 y 3 y el enlace único de instalación) · Foundry v14 (build 367) · D&D 5e 5.3.3

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Mundo de pruebas | `afti-test` («afti test»), con escena de prueba, GM y dos jugadores (Thorin y Lyra). |
| `/earn` | Solo el GM. |
| Distancias de viaje | Kilómetros por defecto (`afti-wtravel` → Unidad). |
| Reparto de botín | Modo «libre» por defecto. |
| Ámbito de la reputación | «Ambos»: grupo y personaje. |
| Sonidos | CC0 de Freesound, exterior e interior por clima; los de los eventos, generados por código (`tools/effects.py`). Detalle en `CREDITS.md`. |
| Valor fijo al esconder (GM) | Es la CD exacta: no se le suma la luz ni el clima. La tirada y el Sigilo pasivo sí los suman. |
| Quién descubre lo escondido | Solo quien busca, por defecto; se cambia a «todo el grupo» en los ajustes. Una puerta descubierta la ven todos. |
| Portadas de la galería | Dibujadas por código (`tools/covers.py`), sin material de terceros. |
| Facción de PNJ no vinculados | Se guarda en el actor base: todas sus copias comparten facción y reputación. |
| Publicación | Una release por versión (`v0.1.2`) con los 18 módulos; los manifiestos apuntan a `releases/latest`. |
| «Que me salga la burbuja del…» (frase cortada) | Interpretado como: el GM recibe aviso con sonido y la ventana de conversación cuando un jugador empieza a hablar; los bocadillos sobre los tokens solo aparecen a quien puede leer el mensaje. |

## Probado en vivo (GM + 2 jugadores)

- Doble clic de jugador: menú «Tienda / Hablar» en el Mercader, botín en el Bandido muerto (con control de distancia).
- TalkTo: aviso al GM, varios PNJ (añadir y quitar), volúmenes (Lyra a 22 casillas solo lee los gritos), «Hablar como» cambia el autor del chat, fin de conversación restaura el chat.
- Wallet: aviso y cuenta animada al ganar y gastar.
- W.Clock: plegar, desplegar, arrastrar (guarda posición), modo «al cambiar», tiempo real y motivo de pausa.
- B.Hide: informe privado al GM y token invisible para quien no lo ve.
- B.Fog: diagnóstico y «Ver como el grupo».
- W.Weather: dibujar interior; el sonido cambia de `rain.ogg` a `rain-in.ogg` al entrar.
- Galería: las 18 portadas cargan.
- Rep: facción en PNJ, precio ×0,9 en amistoso, no vende en hostil, etiqueta en TalkTo.
- W.Auto: esconder a las 20:00, mostrar a las 08:00 y moverse a un punto a las 08:30.
- W.Travel: plan de 30 km, avance por horas y por día, aviso de raciones y agua, llegada.
- CallGM: llamada del jugador, lista del GM, respuesta que llega al jugador.
- Ajustes: un jugador solo ve 12 preferencias de experiencia.
- `tools/check.sh`: sintaxis de todos los .js y JSON válidos.

## Probado en vivo, rondas 2 y 3 (GM + 1 jugador)

- Rep: +35 y −60 con cambio de nivel, vistos por el jugador. Wallet sigue igual con el aviso compartido.
- W.Control: ventanas y diálogos por encima; se aparta al elegir o dibujar en el mapa y vuelve después.
- B.Hide: esconder con valor fijo y Sigilo pasivo, cambiar el valor y volver a tirar; Percepción baja y alta, con pared de por medio y con la puerta abierta; puerta, placa, trampa y palanca escondidas y descubiertas; percepción pasiva; `Mayús+F`.
- Eventos: crear placa, trampa, zona y puerta desde los botones; campanilla al abrir, sonido al cerrar y aviso con llave; placa con dos personajes; daño, texto, espera y teletransporte; filtro de quién la activa; encender, probar, reiniciar y borrar.
- Palanca (loseta) usada por el jugador.
- TalkTo: retratos del mismo tamaño, quien habla al frente, imagen propia desde la ficha (como jugador).
- W.Weather: dos zonas seguidas e independientes, encender y apagar, «Separar», seleccionar en el mapa y borrar.
- W.Auto: caminar a través de una pared y salto de dos horas.

## Escrito y sin probar en vivo

- Enlace único de instalación: comprobado siguiendo las dependencias como lo hace Foundry; falta instalarlo desde cero en un Foundry limpio.
- Compartir los descubrimientos con todo el grupo (ajuste «todo el grupo»).
- Acciones de luz, sonido ambiental, diario, macro, pausa, botín, tienda, reputación y clima desde un evento: se ha comprobado su formulario, no su efecto.
- Los sonidos se han comprobado por su reproducción en el navegador, no de oído.

## Pendiente de ti

- **Usuario de GitHub:** `LiraOL` (`GITHUB_USER` en `tools/modules_meta.py`).
- **Licencia:** el proyecto no tiene archivo `LICENSE`; elige una antes de publicar (los sonidos son CC0 y las portadas son propias, así que no limitan la elección).

## Notas

- Foundry pide una ventana de al menos 1024 × 768; por debajo avisa y algunas ventanas no caben.
- El alcance de «hablar» y «gritar» se mide desde los tokens de los jugadores en la escena. Un jugador sin token en la escena solo lee lo que se dice en conversaciones de las que forma parte.
- B.Fog necesita que los tokens de los jugadores tengan visión; el diagnóstico lo comprueba y lo arregla con un clic.
