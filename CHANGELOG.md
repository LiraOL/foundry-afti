# Cambios

## 0.2.0 — 2026-12-07

### Jugar desde el móvil

- **Interfaz para móvil (Núcleo):** una interfaz pensada para el pulgar que sustituye a la de Foundry en pantallas pequeñas. Se enciende en cada dispositivo, y a quien entra con un teléfono se le ofrece.
- **Mapa:** un dedo mueve la vista y dos la acercan. Al tocar una casilla se ve el camino, que rodea paredes, y los metros antes de confirmar. Las flechas mueven el token de casilla en casilla.
- **Lo que hay cerca:** botones junto al pulgar para hablar, comprar, abrir una puerta o un cofre y usar una palanca.
- **Ficha resumida de D&D 5e:** vida, estados, tiradas, armas, conjuros, mochila y rasgos en botones grandes. Después de atacar, el botón de daño aparece junto al pulgar.
- **Combate:** orden de turnos, iniciativa, movimiento gastado y *Terminar turno*.
- **Ventanas:** conversación, tienda, botín, chat, diarios, ajustes y ficha completa, adaptadas a la pantalla, también en horizontal y para zurdos.
- **Conexión:** si el teléfono pierde la red, sigue intentándolo y vuelve solo a la partida.

### Al recargar la página

- **Núcleo:** quien estaba en otra escena con su personaje vuelve a ella. Antes Foundry lo dejaba en la escena activa.

### Conversaciones

- **Participantes:** la ventana se abre solo al GM y a quienes empiezan a hablar, aunque los jugadores compartan la propiedad de los personajes. Otro jugador se une si se acerca e interactúa con cualquiera de los que hablan, y no ve lo que se dijo antes.
- **Participantes:** cuando empieza el GM, vienen marcados solo los jugadores que están cerca.
- **Saludos:** frases que el PNJ dice solo al empezar a hablar con él, una al azar o todas en orden.
- **Globos en el mapa:** lo que se dice sale en un globo pequeño sobre el token de quien habla, y unos puntos mientras escribe. Los susurros no salen. Cada jugador puede quitarlos.
- **Idiomas, con Polyglot:** cada personaje habla los idiomas de su ficha y solo entiende los que sabe, en la ventana, en el chat y en los globos. El GM ve quién no entiende cada frase y puede fijar el idioma de cada PNJ.
- **Idiomas, hechizos:** *Comprender idiomas* y *Don de lenguas* permiten entenderlo todo. En D&D 5e su efecto se pone solo al lanzarlos.
- Si dos personas hablan a la vez, o alguien habla mientras el GM aprueba a otro, ya no se pierde ninguna frase.
- Los signos como «&» se leen bien en la ventana.
- Las tarjetas de objetos, hechizos y otros módulos ya no entran en la conversación como si fueran una frase.
- `T` se une a la conversación que haya al alcance, aunque otro PNJ esté igual de cerca.
- Quien se va a otra escena sale de la conversación, y un PNJ cuyo token se borra también.
- Un jugador ya no puede ponerse a hablar con un PNJ muerto. El GM sí puede abrir esa conversación.
- El editor de poses se llama ahora *Poses y conversación*.

### Grupos, mundo y exploración

- **Grupos (Núcleo):** varias partys en el mismo mundo. Monedas, descansos, viajes, reputación y búsquedas usan el grupo que toca.
- **W.Clock:** los descansos corto y largo abren una lista para elegir quién descansa. Cada personaje lo hace solo y el reloj avanza una vez.
- **W.Clock:** se puede poner día, mes, año y hora.
- **W.Control:** las secciones se ordenan arrastrando y se pliegan con un clic en el nombre. Una sección o el panel entero se sacan a otra ventana, para otro monitor.
- **W.Light:** de noche, quien no tiene visión en la oscuridad solo ve lo iluminado, y quien la tiene ve en blanco y negro hasta su alcance. Se ajusta en el mundo y en cada escena.
- **B.Interact:** nuevo evento **paso**, que lleva al personaje (o a todo su grupo) a otra escena, con su jugador detrás. También como acción de cualquier evento.
- **B.Interact:** puertas que necesitan una llave concreta.
- **B.Interact:** compendio de trampas, con 12 ya hechas y las que guardes. Se exporta y se importa.
- **B.Interact:** una palanca u objeto con una acción de reputación ya no deja bloqueados los eventos siguientes.
- **B.Hide:** límite de intentos por personaje y por grupo para cada cosa escondida.
- **Loot:** solo se puede saquear a una criatura mientras está muerta y le queda algo. Si se recupera, se cierra el botín.
- **Rep:** el jugador cambia entre la reputación del grupo y la suya. Cada grupo lleva la propia.
- **Shopy:** arreglado añadir objetos a la tienda. Ahora se prepara en dos pestañas de la ficha del PNJ, *Tienda* y *Botín*, con un buscador de objetos y las existencias compartidas entre las dos.
- **Shopy:** el regateo cambia de verdad los precios, y cada tienda elige cuántos intentos hay al día.
- **TalkTo:** *Hablo* es un botón que se mantiene pulsado mientras hablas.
- **Palancas, cofres y escondites:** el alcance se mide desde el centro de la imagen. Antes se medía media imagen desplazado.
- **W.Light:** avisa cuando la oscuridad de la escena está bloqueada en Foundry, con un botón para desbloquearla. El porcentaje ya no se queda a medias durante la transición.
- **B.Fog:** los tokens recordados siguen en el mapa al recargar, y se olvidan al reiniciar la niebla de la escena.
- **B.Interact:** el botón *Guardar* de un objeto está siempre a la vista, aunque tenga muchas acciones.
- Casillas y selectores descolocados en W.Control, W.Travel, B.Hide y Loot, y el aviso del chat al coger un objeto.

### Venta en las tiendas

- **Shopy:** venta rehecha. Pestañas grandes *Comprar* y *Vender*; se eligen varios objetos y cantidades y se venden juntos, con el total a la vista antes de confirmar.
- **Shopy:** cada tienda decide si compra a los jugadores, qué tipos de objetos y qué porcentaje paga.
- **Shopy:** no compra objetos sin identificar ni contenedores con algo dentro, y nunca paga más de lo que cobra por lo mismo.
- **Shopy:** el total y el botón de comprar o vender quedan siempre a la vista, y la lista ya no vuelve arriba al cambiar una cantidad.
- **Shopy:** los precios y los pagos van en oro, plata y cobre, sin platino.
- **Shopy:** el resultado de comprar, vender o regatear sale dentro de la tienda y no tapa las pestañas.
- **Shopy:** la ventana se actualiza al momento si la tienda abre, cierra o muere el tendero.

## 0.1.2 — 2026-12-06

- **Instalación:** el manifiesto de Afti Tools (`afti-gallery.json`) instala los 18 módulos con un solo enlace.

## 0.1.1 — 2026-12-06

- **TalkTo:** todos los retratos miden lo mismo, tenga la imagen la resolución que tenga. El GM elige si la imagen llena el marco o se ve entera (*Ajustes → Afti Tools*).
- **TalkTo:** quien habla sale al frente, más grande y por encima de los demás, que se oscurecen. Sigue delante después de enviar la frase, hasta que hable otro.
- **TalkTo:** imagen propia para las conversaciones, distinta del retrato y del token. Se elige con el botón sobre el retrato de la ficha o en el menú de su cabecera.
- **TalkTo:** lo que estás escribiendo ya no se borra cuando otro habla.
- **W.Weather:** lista de zonas de interior en el panel: activar o desactivar, renombrar, ver en el mapa y borrar cada una por separado. Las demás regiones de la escena también se pueden marcar desde ahí.
- **W.Weather:** cada zona que se dibuja es una región nueva (antes se añadía a la anterior). «Separar» divide las que ya quedaron unidas.
- **Rep:** aviso animado al subir o bajar la reputación, como el de Wallet: la diferencia, y después el valor, la barra y el nivel se mueven hasta el nuevo. Cada jugador elige si lo ve y su volumen.
- **Rep:** en las conversaciones, la etiqueta del PNJ sale por encima de la cabeza y no le tapa la cara.
- **W.Control:** las ventanas salen siempre por encima del panel. Al elegir o dibujar algo en el mapa, el panel se aparta solo y vuelve al terminar.
- **B.Hide:** el GM esconde uno o varios tokens tirando Sigilo, con su Sigilo pasivo o con un valor fijo (la CD exacta, sin contar luz ni clima). El valor se cambia o se vuelve a tirar cuando quiera.
- **B.Hide:** una tirada de Percepción descubre lo que esté escondido cerca, a la vista y con una CD igual o menor. El resultado llega en privado al jugador y al GM. Botón de buscar en el HUD del token y `Mayús+F`.
- **B.Hide:** puertas y mecanismos escondidos con el mismo sistema (Percepción o Investigación, y percepción pasiva). Ventana «Escondidos y secretos» con todo lo oculto de la escena.
- **B.Interact:** ventana de **eventos** (botón ⚡): placa de presión, trampa, zona, puerta u objeto. Se marca en el mapa y se elige qué pasa al pisarla y al dejarla, o al abrir, cerrar o intentar abrir una puerta con llave.
- **B.Interact:** una puerta nueva viene ya con una campanilla al abrirse. Ocho sonidos incluidos, y se puede usar cualquier archivo propio.
- **Acciones (B.Interact y W.Auto):** editor nuevo. Las puertas, luces y tokens se eligen con un clic en el mapa, y cada acción se puede probar. Nuevas: sonido, esperar, mover o esconder tokens, daño a quien lo activa, encender o disparar otro evento.
- **W.Auto:** las rutinas ya no se quedan paradas en las paredes ni en las puertas cerradas.
- **CallGM:** con la barra lateral plegada, el botón del jugador es solo el icono (antes salía cortado).

## 0.1.0 — 2026-12-06

Primera versión de los 18 módulos:

- **Wallet:** aviso animado al ganar o gastar monedas (diferencia durante un segundo y después el total contando), con sonido suave sintetizado. Preferencias por jugador: ver el mío, todos o ninguno, y volumen.
- **B.Fog:** modo de exploración en la configuración de la escena, diagnóstico con arreglos de un clic y «Ver como el grupo» para el GM.
- **B.Hide:** el GM ve a los escondidos semitransparentes y recibe en privado quién los ve y quién no.
- **Loot:** doble clic en un enemigo muerto abre su botín (si estás a distancia).
- **Shopy / TalkTo:** los jugadores abren tienda o conversación con doble clic en el PNJ; icono de tienda configurable encima del PNJ; aviso y ventana al GM cuando un jugador empieza a hablar.
- **TalkTo:** varios PNJ por conversación; susurrar, hablar y gritar con alcance por distancia; al elegir quién habla, el chat del GM pasa a ese personaje; la caja de diálogo baja siempre a la última línea.
- **W.Clock:** asa para arrastrar, botón para plegar, modo «solo al cambiar la hora» elegible por cada jugador, botón de tiempo real con velocidad y pausa automática (partida en pausa o combate).
- **W.Weather:** zonas de interior (dibujar, marcar región o escena) y pistas de audio de interior para cada clima.
- **Ajustes:** una sola pestaña «Afti Tools»; los jugadores solo ven preferencias de experiencia.
- **Rep:** la facción de un PNJ con token no vinculado se guarda en su actor (antes no cambiaba los precios); etiqueta de reputación en todos los PNJ de la conversación.
- **Galería:** portadas propias para los 18 módulos.
