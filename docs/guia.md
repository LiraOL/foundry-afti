# Guía de uso

- [Para todos los módulos](#para-todos-los-módulos) · [Jugar desde el móvil](#jugar-desde-el-móvil)
- [TalkTo](#talkto) · [Rep](#rep) · [Lectern](#lectern) · [Tak](#tak)
- [Wallet](#wallet) · [Shopy](#shopy) · [Loot](#loot)
- [W.Clock](#wclock) · [W.Light](#wlight) · [W.Weather](#wweather) · [W.Auto](#wauto)
- [B.Fog](#bfog) · [B.Hide](#bhide) · [B.Interact](#binteract)
- [W.Control](#wcontrol) · [CallGM](#callgm) · [Safety](#safety)

## Para todos los módulos

**Doble clic en un token.** Un jugador que hace doble clic en el token de un PNJ abre lo que corresponda: hablar (TalkTo), tienda (Shopy) o botín (Loot). Si hay varias opciones, aparece un menú.

**Grupos.** Se crean en la sección *Grupos* de W.Control o con el botón *Grupos* de la pestaña de ajustes de la barra lateral. Puede haber varios en el mismo mundo, y cada personaje está en uno solo. El grupo *En juego* es el que usa el GM por defecto para monedas, descansos, viajes y reputación; cada jugador usa siempre el de su personaje. Sin grupos, cuentan todos los personajes juntos.

**Distancia con colores.** Al mover un token, la distancia sale en verde si le llega con su velocidad, en amarillo si tendría que correr y en rojo si no le llega ni corriendo. En combate cuenta lo ya movido en el turno, que se ve debajo del token. Cada persona lo quita en sus ajustes.

**Activar y desactivar módulos.** En la lista *Afti Tools*, cada módulo tiene *Abrir*, *Ajustes* y *Desactivar*. Al desactivar uno se recarga el mundo para todos; sus datos no se borran.

## Jugar desde el móvil

El Núcleo trae una interfaz para teléfonos. Sustituye a la de Foundry solo en el dispositivo donde se enciende: el resto de la mesa no nota nada.

**Encenderla.** Al entrar con un teléfono sale una tarjeta que la ofrece. También está en *Configurar ajustes → Afti Tools → Interfaz para móvil*. Se apaga en *Más → Interfaz normal de Foundry*.

**Antes de jugar,** el GM asigna a cada jugador su personaje y pone su token en la escena.

### El mapa

| Gesto | Qué hace |
|---|---|
| Arrastrar un dedo | Mover la vista |
| Dos dedos | Acercar y alejar |
| Tocar una casilla | Preparar el camino; **Ir** lo recorre. **Punto** fija esa casilla y deja elegir la siguiente |
| Arrastrar el token propio | Enseñar el camino mientras se arrastra, y recorrerlo al soltar |
| Tocar un token | Hablar, comprar, atacar, apuntar, acercarse. En el propio: apuntarse o abrir la ficha |
| Tocar una puerta, un cofre o una palanca | Usarlo. Si está lejos, prepara el camino hasta al lado |
| Mantener el dedo | Señalar ese punto a los demás |

Las flechas mueven el token de casilla en casilla, y el botón del centro devuelve la vista al personaje.

**Volar y trepar.** Si el personaje tiene velocidad de vuelo o de trepar, al lado de las flechas sale una columna para subir y bajar de casilla en casilla, con la altura sobre el suelo en medio. Al subir pasa a volar (o a trepar, si no vuela) y gasta esa velocidad, también en combate; al volver al suelo, anda otra vez. Las paredes siguen bloqueando: trepar solo sirve para ganar altura. Lo paran los techos y los suelos de los niveles de la escena, y no baja del suelo del nivel donde está. En el ordenador se sube y se baja como en Foundry: con Ctrl + rueda mientras se arrastra el token, o desde su menú.

Encima de las flechas, o a su lado, salen los botones de lo que hay al alcance; si hay muchos, el último los despliega. Lo escondido no sale hasta que el personaje lo descubre.

**Recorridos con varios puntos.** Toca una casilla, pulsa **Punto**, toca la siguiente y así hasta el final; **Ir** hace el recorrido entero. La flecha quita el último punto y la ✕ lo cancela todo. Los colores son los de la [distancia](#para-todos-los-módulos).

### La barra inferior

- **Personaje:** vida, estados, concentración, características, salvaciones, habilidades y descansos. Se toca lo que se quiere tirar; *Ventaja* y *Desventaja* están abajo. Con varios personajes, el botón de la cabecera cambia de uno a otro.
- **Acciones:** armas, conjuros, mochila y rasgos. Después de atacar, el botón de daño aparece junto al pulgar, con el crítico ya contado.
- **Dados:** cualquier combinación de dados, y las últimas tiradas para repetirlas.
- **Chat:** los mensajes y la caja para escribir.
- **Más:** llamar al GM, semáforo, votación, buscar, esconderse, reputación, diarios, macros, escenas, ficha completa y las opciones de esta interfaz.

Arriba está la vida del personaje. En combate se añaden la CA, el orden de turnos, lo que se ha movido y los botones *Iniciativa* y *Terminar turno*.

Los objetivos marcados salen en una tira bajo la cabecera: al tocar uno se va a él, y con su ✕ se quita.

El gesto *atrás* del teléfono cierra lo que esté abierto.

### Ajustes del teléfono

- **Mano izquierda** y **quitar las flechas** se cambian en *Más*.
- **Pantalla completa** sale en *Más* si el navegador la permite.
- Si el mapa va lento, baja el modo de rendimiento (*Performance Mode*) de Foundry: *Más → Ajustes y salir → Configurar ajustes → Núcleo*.

Con un sistema que no sea D&D 5e funcionan el mapa, los dados, el chat y *Más*; la ficha se abre en su ventana normal.

## TalkTo

**Empezar.** Un jugador empieza con doble clic en el PNJ o con la tecla `T` cerca de él. El GM recibe un aviso con sonido. El GM puede empezarla desde el HUD del token o desde W.Control, y elige quién participa: vienen marcados los jugadores que están cerca.

**Quién participa.** La ventana de conversación se abre solo al GM y a quienes la empezaron. Otro jugador se une si se acerca y hace doble clic en cualquiera de los que hablan, o pulsa `T`. Desde ese momento aparece en la ventana, y no ve lo que se dijo antes. El GM puede enseñar la conversación a toda la mesa con un botón. Quien se va a otra escena sale de ella. En el mundo solo hay una conversación abierta a la vez.

Con un PNJ muerto, un jugador no puede empezar a hablar; el GM sí puede abrir la conversación.

**Volumen.** Decide quién recibe cada frase:

| Volumen | Quién lo oye |
|---|---|
| Susurrar | Solo los que están en la conversación |
| Hablar | También los personajes a 8 casillas o menos |
| Gritar | También los personajes a 30 casillas o menos |

Quien oye sin participar lo lee en el chat. Las dos distancias se cambian en los ajustes.

**Globos en el mapa.** Lo que se dice sale en un globo pequeño sobre el token de quien habla, y unos puntos mientras escribe. Solo lo ve quien puede oírlo, y los susurros no salen nunca. Cada jugador puede quitarlos en sus ajustes.

**Frases de saludo.** En *Poses y conversación* (menú de la cabecera de la ficha) el GM escribe las frases que el PNJ dice solo cuando alguien empieza a hablar con él, una por línea. Puede decir una al azar o todas en orden. `{nombre}` se cambia por el nombre de quien le habla.

**Idiomas.** Con [Polyglot](https://foundryvtt.com/packages/polyglot) activo aparece un selector de idioma junto al volumen.

- Un personaje solo puede hablar los idiomas de su ficha. El GM puede elegir cualquiera, y ve quién no lo entiende.
- Quien no entiende un idioma ve sus letras, sin saber cuál es, tanto en la ventana como en el chat y en los globos.
- *Comprender idiomas* y *Don de lenguas* (en español o en inglés) permiten entenderlo todo mientras dura su efecto. Con *Don de lenguas*, además, todos entienden a quien habla. Al lanzar cualquiera de los dos en D&D 5e el efecto se pone solo; se puede desactivar en los ajustes.
- A cada PNJ se le puede fijar el idioma en el que habla por defecto.
- Un personaje sin idiomas en la ficha habla el común.

**Hablar por un PNJ (GM).** Al elegir a alguien en *Hablar como*, el chat del GM también habla por ese personaje. Con **+** se añaden los PNJ seleccionados y con **x** se quitan. Las respuestas predefinidas se dicen con un toque.

**Hablar de viva voz.** El botón *Hablo* se mantiene pulsado mientras se habla y pone al personaje al frente.

**Imagen.** Cada personaje puede tener para las conversaciones una imagen distinta del retrato y del token. Se elige con el botón de diálogo sobre el retrato de la ficha, o con *Imagen de TalkTo* en el menú de su cabecera. Para usar el explorador de archivos, un jugador necesita el permiso de Foundry correspondiente; sin él, puede escribir la ruta.

## Rep

`Mayús+R` abre el panel. El jugador elige si ve la reputación de su grupo o solo la suya. El GM la cambia desde el panel o con `/rep <facción o PNJ> +5 motivo @Personaje`.

Al cambiar, un aviso muestra la diferencia, y después el valor, la barra y el nivel nuevos. Cada jugador elige si lo ve y su volumen.

## Lectern

Libros que se leen como libros de verdad, estanterías en el mapa y un diario para cada personaje.

**Crear libros (GM).** El botón *Biblioteca* de la barra de diarios abre la biblioteca, que también es una sección de W.Control. *Libro nuevo* crea uno para escribirlo en Foundry: cada página de texto o de imagen del diario empieza en una hoja nueva, y los secretos no salen. *Desde un PDF* usa sus páginas tal cual; queda mejor en tamaño A5. Un diario de Foundry que ya existe se convierte con *Convertir en libro* en su menú, o soltándolo en la biblioteca. Los jugadores no necesitan permiso sobre el diario: leen el libro cuando lo tienen delante.

**La tapa.** Al tocar un libro en la biblioteca se cambian el título, el autor, los colores de la tapa, las letras y el papel, el material (cuero, tela, madera, metal o papel), los adornos, el tipo de letra y una imagen, en un marco o en toda la tapa. Un PDF puede usar su primera página como tapa. Los cambios se ven al momento, también en los ejemplares que llevan los personajes.

**Leer.** La hoja se pasa con las flechas de abajo, tocando el lado derecho o izquierdo de la página, deslizando el dedo o con las teclas ← y →. En una ventana estrecha se ve una página cada vez.

**Luz.** Se lee con la luz que hay en la casilla del personaje. Con poca luz la página se ve oscura, a oscuras no se lee nada, y con visión en la oscuridad se ve en blanco y negro. Junto a una antorcha o una hoguera, la página toma su color y parpadea. La tinta que brilla se lee a oscuras: en todo el libro, con la casilla del editor, o solo en algunos pasajes, seleccionándolos en el editor de texto de Foundry y eligiendo *Lectern → Tinta que brilla*. El GM lee siempre con luz, salvo que tenga seleccionado el token del personaje. El destello de un relámpago no deja leer. Todo esto se quita con el ajuste *Hace falta luz para leer*.

**Tinta mágica.** Solo la leen quienes tengan activo *Detectar magia*, *Ver lo invisible* o *Visión verdadera*, o visión verdadera en la ficha; para los demás, la página parece en blanco. Al lanzar uno de esos conjuros desde la ficha, el efecto se pone solo y dura lo que dura el conjuro. En un libro, la casilla *Escrito con tinta mágica* del editor la pone en todo el libro, y *Lectern → Tinta mágica*, en el editor de texto de Foundry, en los pasajes seleccionados. En el diario se escribe con el frasco de tinta mágica; quien escribe la ve muy tenue, para poder moverla o borrarla. El GM la lee siempre, salvo que tenga seleccionado el token de un personaje.

**Idiomas.** Con Polyglot, un libro puede estar escrito en un idioma: quien no lo sabe ve el texto con sus letras, y las páginas de un PDF, borrosas. Para pasajes sueltos se usa el menú de Polyglot del editor.

**Estanterías.** En la biblioteca, *Estantería nueva* pide marcar en el mapa dónde está; también se puede añadir el comportamiento *Estantería de libros (Lectern)* a cualquier región. El GM pone libros con *Añadir libros* o soltándolos desde la barra de diarios. Cuando un jugador ve la zona, aparece un icono; si está cerca (el alcance se ajusta en la región), lo toca y ve los lomos. Al elegir uno puede leerlo o llevárselo: va a su mochila y desaparece de la estantería. En cada libro, el GM decide si se puede sacar. Abajo salen los libros que lleva el personaje, para dejarlos.

**Libros en la mochila.** Son objetos: se dan, se cambian y se venden como los demás, y *Leer* en su menú los abre. Desde la biblioteca, *Dar a un personaje* pone uno en una mochila.

**El diario.** La ficha de cada personaje tiene una pestaña *Diario*. La primera vez que se abre trae un diario en blanco (se quita con el ajuste *Diario al empezar*); si lo pierde, tendrá que comprar o encontrar otro. *Abrir en grande* lo abre en su propia ventana, y todo se guarda solo.

| Herramienta | Qué hace |
|---|---|
| Mano | Leer: tocar la página pasa la hoja |
| Escribir | Tocar donde se quiera y escribir, en tres tamaños |
| Pluma | Dibujar a mano, con tres grosores |
| Goma | Borrar trazos de pluma |
| Mover | Mover y cambiar de tamaño textos, dibujos e imágenes. La papelera, o la tecla Supr, los borra |

- **Tintas.** La negra siempre está; las de colores, la que brilla y la mágica, mientras el personaje lleve el frasco. Al activar Lectern se crea el compendio *Lectern: tintas y diarios*, con los frascos y un diario en blanco para ponerlos en las tiendas. *Tintas y diarios*, en la biblioteca, lo abre y repone lo que se haya borrado.
- **Idioma.** Lo que se escribe en un idioma solo lo leen quienes lo saben.
- **Imágenes.** Con el botón de imagen, arrastrando un archivo o pegándolo. Las imágenes que se muestran, como las de *Mostrar a los jugadores*, tienen una pluma en la cabecera que las pega en el diario.
- **Más hojas.** En la última página, el botón **+** añade una hoja.
- **Enseñar estas páginas** muestra las páginas abiertas a otros jugadores conectados. Las leen con su luz y sus idiomas.
- **La tapa** del diario se cambia con el botón del libro.

**Desde el móvil.** Las estanterías cercanas salen entre los botones del mapa, y *Más → Diario* abre los libros que lleva el personaje y su diario, donde también se escribe y se dibuja.

## Tak

Un juego de mesa para dos, de James Ernest y Patrick Rothfuss. Gana quien une dos lados opuestos del tablero con un camino de piezas suyas. Las reglas completas, con dibujos, están en *Cómo se juega*, dentro del propio juego.

**Empezar una partida.** Con `/tak` en el chat, con el botón *Jugar a Tak* de la pestaña de ajustes de la barra lateral, o en *Más → Jugar a Tak* en el móvil. Se elige rival, tablero (de 3×3 a 8×8; lo normal es 5×5 o 6×6) y quién empieza:

| Rival | Cómo va |
|---|---|
| Un jugador conectado | Le llega el reto y lo acepta o lo rechaza |
| Quien quiera | Queda en el chat hasta que alguien lo acepte |
| El ordenador | Tres niveles: principiante, con soltura y experto |
| Un PNJ | Los que juegan a Tak; ver más abajo |
| Dos personas en esta pantalla | Se turnan en el mismo ordenador o tableta |

La partida es un mensaje de chat con el dibujo del tablero. Cualquiera la abre desde ahí para mirar, y se puede cerrar y seguir otro día. Mientras haya una a medias, `/tak` y el botón vuelven a ella; `/tak nueva` empieza otra.

**Jugar.** Se elige llana, muro o angular y se toca una casilla vacía. Para mover, se toca una pila propia (cada toque de más coge una pieza menos) y luego hacia dónde va; cada toque deja una pieza. Con el dedo, para poner una pieza hay que tocar dos veces la casilla. También se juega entero con el teclado: flechas, Intro, `1`, `2` y `3` para elegir pieza, y Escape.

El juego avisa de *¡Tak!* cuando alguien está a una jugada de hacer camino. En *Más opciones* se puede dejar para que lo cante cada uno, y dar ventaja a quien empieza en segundo lugar. Durante la partida se pueden repasar las jugadas, girar el tablero, verlo desde arriba, cambiar su aspecto (madera, mármol o tapete), ofrecer tablas, pedir deshacer y copiar la partida en PTN, la notación habitual de Tak. Al acabar, *Revancha* cambia quién empieza y lleva la cuenta de puntos.

**Apuestas.** Con Wallet y el GM conectado, se escribe la apuesta como en Wallet (`5g`, `2p`). Se cobra a las dos partes al empezar y quien gana se lleva todo. Con tablas o si se anula la partida, cada parte recupera lo suyo.

**PNJ que juegan.** En la ficha del PNJ, pestaña **Tak**, el GM marca *Juega a Tak*, su nivel, la apuesta máxima y si paga con lo que lleva encima. Los jugadores le retan con doble clic en su token. El GM puede jugar por él en cualquier momento con el botón de la mano y luego devolvérselo.

**Desde los eventos.** La acción *Jugar a Tak* abre la ventana de partida nueva a quien la activa: sirve para poner un tablero en una taberna con B.Interact. En W.Control, la sección *Tak* tiene las partidas en marcha.

## Wallet

| Comando | Quién | Qué hace |
|---|---|---|
| `/earn 5g @Thorin motivo` | GM | Da monedas |
| `/pay 1g2p @Lyra motivo` | Todos | Paga a otro personaje |
| `/wallet` | Todos | Muestra las monedas |

El cambio entre monedas es automático.

## Shopy

**Preparar la tienda (GM).** La ficha de un PNJ tiene dos pestañas más: *Tienda* y *Botín*. En *Tienda* se añaden objetos arrastrándolos (también una carpeta o un compendio entero) o con el buscador, y se ponen precio y existencias. En *Botín* está lo que se encuentra si muere: su inventario y lo que tiene a la venta. Las existencias son las mismas: lo que se vende ya no se puede saquear, y al revés. Los PNJ con tienda llevan un icono encima, que se cambia en los ajustes o en cada uno.

**Comprar y vender.** La ventana tiene una pestaña para cada cosa, y los precios van en oro, plata y cobre. En *Vender*, el jugador ve lo que lleva y lo que le pagan, elige cantidades y confirma con el total a la vista. La tienda no compra lo que no tiene precio, lo que está sin identificar ni los contenedores con algo dentro. El GM decide si la tienda compra, qué tipos de objetos y qué porcentaje paga (50 % por defecto); nunca paga más de lo que cobra por lo mismo.

**Regatear.** En cada tienda se elige cuántas veces al día puede intentarlo cada personaje (0: no se regatea). El resultado cambia el precio de todo lo que compra, y cada intento sustituye al anterior.

**Idioma y reputación.** En *Precios y regateo*, con Polyglot, se elige el idioma del tendero (uno concreto o *El que habla en TalkTo*) y cuánto sube el precio a quien no lo habla; el jugador ve en la tienda por qué le sale más caro. Con Rep, cada tienda puede cambiar cuánto suben o bajan los precios con *Desconfiado*, *Amistoso* y *Aliado*, en porcentaje: positivo, más caro; negativo, más barato. Vacío, se usa la tabla de Rep, que sale en gris. Al venderle, al revés: si cobra más, paga menos.

## Loot

Una criatura solo se puede saquear mientras está muerta y le queda algo; entonces aparece el icono. Si se recupera, el icono desaparece y se cierra la ventana de quien la estaba saqueando. `Mayús+L` abre el botín cercano.

**Objetos misteriosos.** El GM prepara un objeto para que los jugadores no sepan qué hace. Está en el menú de la cabecera de su ficha, con clic derecho en el inventario y en el botón **?** de los cofres, los enemigos y las tiendas. Elige:

- El nombre, la descripción y la imagen que ven los jugadores. El nombre viene propuesto: *Frasco sin etiqueta*, *Anillo extraño*…
- Cuándo se revela: *Al usarlo*, *Al usarlo o ponérselo* o *Solo cuando lo revele yo*.

El jugador lo lleva en la mochila como cualquier otro, sin tirada, fórmula, cargas ni precio. Al usarlo se le avisa de que no sabe lo que hace; si sigue adelante, se revela, se usa de verdad y el chat cuenta a todos lo que era. Con *Solo cuando lo revele yo* se puede usar, pero sigue sin saberse qué es. El GM ve el nombre de verdad al lado del inventado, y cuando lo usa él elige si lo revela o no.

Los objetos se guardan como *sin identificar* de D&D 5e: identificarlo desde su ficha, o con *Revelar ahora*, también lo revela. Los jugadores no pueden identificarlo ellos. Si el objeto es de un compendio cerrado, se copia antes a los objetos del mundo.

## W.Clock

**El reloj.** Se arrastra por el asa ⋮⋮ y se pliega con **–**. Cada jugador elige si lo ve siempre, solo al cambiar la hora o nunca. Con ▶ el GM activa el tiempo real, con velocidad de ×1 a ×60, y puede hacer que se pare con la partida en pausa o en combate.

**Quién ve la hora (GM).** El botón del ojo del reloj decide qué ven los jugadores, todos o cada uno por separado: la hora completa, interrogantes en la hora y la fecha, interrogantes en todo, solo la fase del día o nada.

**Descansos (GM).** *Descanso corto* y *Descanso largo* abren una lista para marcar quién descansa, con el grupo en juego ya elegido. Cada personaje hace su descanso de D&D 5e y el reloj avanza una sola vez. Se puede elegir que no avance, y que en el corto no se gasten dados de golpe.

**Efectos temporales.** Al terminar un descanso largo, desde W.Clock o desde la ficha, se quitan los efectos que duran 24 horas o menos: *Armadura de mago*, *Ayuda*, *Bendición*, pociones… Si un efecto subía los puntos de golpe máximos, los actuales bajan con ellos. Los que no tienen duración (maldiciones, agotamiento, estados puestos a mano) se quedan, y en el chat sale qué se ha quitado a cada uno. Se apaga con el ajuste *El descanso largo acaba con los efectos temporales* o con la casilla de la ventana del descanso largo.

**Fecha (GM).** El botón *Fecha y hora*, o un clic en la fecha, permite poner día, mes, año y hora. Antes de aceptar dice cuánto avanza o retrocede.

## W.Light

La oscuridad de la escena sigue la hora, y las luces pueden tener horario. Si la oscuridad está bloqueada en la configuración de la escena, no cambia: la sección *Luz* de W.Control lo avisa y permite desbloquearla.

**Noche.** Cuando la oscuridad llega al 70 % (se ajusta), cada personaje ve según su ficha: quien no tiene visión en la oscuridad solo ve lo iluminado, y quien la tiene ve hasta su alcance en blanco y negro. La visión verdadera ve en color. No modifica los tokens ni la escena. En la sección *Luz* de W.Control se activa o se quita en cada escena y se ve qué alcanza cada personaje. *Luz de día* hace que, con luz, se vea todo lo que esté a la vista. El cambio es gradual; cada persona elige en sus ajustes cuántos segundos dura.

## W.Weather

**Zonas de interior.** *Dibujar zona de interior* marca con un rectángulo una casa o una cueva. Dentro, el clima no se ve y se oye la versión de interior. También se puede marcar toda la escena. Cada zona de la lista se activa, se renombra, se busca en el mapa y se borra por separado; *Separar* divide una zona hecha de varias partes, y *Otras regiones* permite usar una región que ya existía.

**Sonidos.** Los de cada clima, de exterior y de interior, se eligen en *Sonidos*.

**Relámpagos de noche.** De noche, cada relámpago deja ver la escena en color durante un segundo a los personajes que están al aire libre, tengan o no visión en la oscuridad. Lo que ven no queda en la niebla de guerra y no descubre a quien está escondido. Se quita con el ajuste *Los relámpagos iluminan la noche*.

## W.Auto

**Rutinas.** Se abren con el botón del calendario en el HUD del PNJ, o desde la sección *Rutinas* de W.Control. Cada una es una lista de pasos: aparecer, ocultarse, ir a un sitio, seguir una ruta o hacer una acción. Un PNJ puede tener varias y sigue una.

**De qué depende.** *La hora del mundo* sigue el reloj y se repite cada día. *El tiempo con la escena activa* y *El tiempo con un jugador en la escena* cuentan minutos y segundos reales, sin reloj, y se paran con la partida en pausa. Estas dos eligen qué pasa al terminar: volver a empezar, quedarse como está o pasar a otra rutina.

**Interrupciones.** Lo que saca a un PNJ de su rutina:

| Cuando | Se elige |
|---|---|
| Ve a un personaje | A quién (cualquiera, un grupo, unos concretos o todos menos esos) y a cuántas casillas |
| Salta una trampa o un mecanismo | Cuál y a cuántas casillas |
| Se abre una puerta | Cuál y a cuántas casillas |
| Recibe daño | — |

Entonces pasa a otra rutina, acude, espera y vuelve, empieza un combate con los que se ven, o abre una conversación con TalkTo. Se le pueden añadir más acciones, limitarlo a una rutina y hacer que ocurra una sola vez. Ejemplos:

- *Guardia que da la alarma:* una segunda rutina con el paso *Ir adonde ha pasado*, y la interrupción *Salta una trampa → Pasa a otra rutina*.
- *Centinela:* *Ve a un personaje → Empieza un combate con los que se ven*. Tiran iniciativa los PNJ, y empieza cuando han tirado los jugadores.

**Moverlo a mano** pausa su rutina; *Reanudar* la continúa. En combate, las rutinas se detienen.

**Puertas.** Los PNJ rodean las paredes, abren las puertas de su camino y las dejan como estaban.

## B.Fog

En *Configurar escena* están el modo de exploración y un diagnóstico con arreglos de un clic (visión del token, alcance, luz global, muros). *Ver como el grupo*, en W.Control, enseña al GM lo que ven los jugadores. Los tokens de los jugadores necesitan tener la visión activada.

Cada jugador recuerda dónde vio por última vez a los tokens que ha perdido de vista. Al reiniciar la niebla de la escena, se olvidan.

## B.Hide

**Esconder (GM).** Selecciona uno o varios tokens y pulsa `Mayús+H` o el botón del ninja en su HUD. Se puede tirar Sigilo por cada uno, usar su Sigilo pasivo, poner un valor fijo o elegir a mano quién lo ve. El GM los ve semitransparentes, con su valor encima, y recibe en privado quién los ve y quién no.

**Escondidos y secretos (GM).** Se abre con el botón del ninja en los controles de tokens, o en la sección *Escondidos* de W.Control. Desde ahí se esconden también puertas y mecanismos, se cambia la CD, se vuelve a tirar, se ve quién los ha descubierto y se revelan. Una puerta escondida es una pared para los jugadores hasta que alguien la encuentra; entonces la ven todos.

**Quién lo ve.** Para cada personaje se decide *Según la tirada*, *Lo ve siempre* o *No lo ve nunca*, al esconder o después, en *Escondidos y secretos*. Con *Elegir quién lo ve* no hay tirada: solo lo ven los elegidos, como un paladín a su deidad. Un jugador que se esconde tiene *Quién me ve siempre* en su ventana.

**Buscar (jugadores).** Cualquier tirada de Percepción descubre lo que esté a 6 casillas o menos, a la vista y con una CD igual o menor. Investigación sirve para puertas y mecanismos. La percepción pasiva también descubre puertas y mecanismos al acercarse. En los ajustes se cambia la distancia y si lo descubre solo quien busca o todo el grupo. En cada cosa escondida se puede elegir otra cosa, y que haga falta una tirada.

**Atravesar a alguien escondido (GM).** Con el movimiento automático de D&D 5e, una criatura escondida bloquea el paso como cualquier enemigo. Si está en el techo o volando alto, se marca *Se puede atravesar* al esconderla o en su desglose, y en *Escondidos y secretos* con el botón de las huellas; su valor lleva entonces una ⇡. Quien choca con ella sin verla se para delante, y le sale *Algo te cierra el paso*. En cada criatura se elige qué pasa entonces: *Preguntarme* (al GM le sale una ventana), *Lo descubre* o *Sigue escondido*. Si lo que le para es una pared, no cuenta como choque. El valor por defecto está en los ajustes.

**Límite de intentos (GM).** Con *Limitar los intentos* se elige cuántas tiradas valen por personaje y cuántas entre todo el grupo. Al acabarse, las siguientes no descubren nada y solo el GM sabe por qué. En los ajustes se pone un límite general. Volver a esconder algo pone la cuenta a cero.

## B.Interact

**Eventos (GM).** Se abren con el botón ⚡ en los controles de tokens, o en la sección *Eventos y objetos* de W.Control. Se elige placa de presión, trampa, paso, zona, puerta u objeto, se marca en el mapa y se añaden las acciones en orden. Cada evento se enciende o se apaga, se prueba, se ve en el mapa, se reinicia y se borra desde su fila. Ejemplos:

- *Campanilla al abrir una puerta:* **Puerta**, clic en la puerta y **Guardar**. La campanilla ya viene puesta.
- *Placa que abre una reja mientras la pisan:* **Placa de presión**; al pisarla, *Puerta → Abrir*; al salir de ella, *Puerta → Cerrar*. Con varios encima, no se cierra hasta que sale el último.
- *Puerta con alarma:* en la puerta, *Al intentar abrirla cerrada con llave* → *Reproducir un sonido → Alarma*.

**Editar una trampa.** Doble clic o clic derecho en su marca del mapa, con la herramienta de seleccionar tokens.

**Opciones para los jugadores.** En el editor de una trampa, una placa o un objeto se prepara lo que puede intentar quien lo ha descubierto: *Saltarla*, *Desarmar*, *Examinar*, *Forzar* u otra. En cada una se pone:

- La tirada y su dificultad. El jugador ve qué se tira, pero no la dificultad.
- Las herramientas, si son necesarias o si dan ventaja. Se buscan en la mochila del personaje.
- Qué pasa al conseguirlo (queda desactivada, pasa al otro lado, se abre) y al fallar (no salta, salta, o salta si falla por 5 o más).
- Acciones para cada caso. Por ejemplo, al fallar con la cerradura de un cofre: *Reproducir un sonido → Alarma* y *Que acudan las criaturas cercanas* (con W.Auto).

El jugador pulsa la trampa y elige en el menú. Si está lejos, se le pide que se acerque.

**Pasos.** Un *Paso* lleva a otra escena, o a otro punto de la misma, a quien lo pisa, y su jugador va detrás. Se elige la casilla de llegada, si pasa todo su grupo, si se pregunta antes, si los jugadores ven el icono y si es secreto. *Crear el paso de vuelta* pone el contrario en el destino. La acción *Llevar a otra escena* sirve para cualquier evento.

**Puertas y cofres con llave.** En el apartado *Llave* del evento de una puerta, o de la ventana de un cofre, se elige, se arrastra o se crea el objeto que la abre. La abre quien lo lleve o, si se marca, alguien de su grupo. Se puede gastar al usarla, decir o no qué llave hace falta y, en las puertas, volver a cerrarse con llave. Un cofre abierto con la llave se queda abierto hasta que se reinicia. Las llaves que se crean aquí van al compendio *Llaves* del mundo, para darlas a un personaje o ponerlas en un botín o una tienda.

**Compendio de trampas.** Tiene 12 ya hechas para colocar con dos clics, y las que se guarden con el marcador de cada fila. Sirven en cualquier escena y se exportan a un archivo para otro mundo.

## W.Control

Las secciones se ordenan arrastrándolas por el asa o por su nombre, y se pliegan con un clic en el nombre. El botón de la ventana saca una sección, o el panel entero, a una ventana aparte para otro monitor; *Volver a traer* la devuelve. Cada dispositivo recuerda su orden y lo que tiene plegado.

**Fijar en columnas.** Con la chincheta, cada sección se queda en su columna y nada cambia de sitio al abrir o cerrar las demás. Se arrastran de una columna a otra, y el borde de abajo cambia su alto. El botón *Disposición* elige el número de columnas y guarda disposiciones con nombre, por ejemplo una para el combate y otra para la ciudad.

**Botones.** En la sección *Botones* se crean los propios, con las mismas acciones que los eventos: sonar una alarma, abrir un portón, mandar a los guardias a un sitio, cambiar una rutina.

## CallGM

`Mayús+G`, el botón de la barra lateral o `/gm texto` avisan al GM en privado. El GM ve la lista de llamadas, también en la tablet, y puede responder.

**Avisos del GM.** Arriba de la lista, el GM escribe un aviso y elige si es para todos o para un jugador. Le sale en pantalla, como una respuesta, y queda en el chat: público si es para todos, en privado si es para uno.

## Safety

**Semáforo.** Debajo del botón *Afti Tools*, en la pestaña de ajustes de la barra lateral, hay tres botones:

| Color | Qué dice |
|---|---|
| Verde | Todo bien |
| Amarillo | Algo me incomoda, pero podemos seguir |
| Rojo | Estoy en mi límite |

Solo lo ve el GM: los demás jugadores no ven ni el color ni quién lo ha cambiado. No hace falta dar explicaciones.

El GM recibe un aviso con sonido cuando alguien se pone en amarillo o en rojo, y con el rojo se le abre la ventana del semáforo. En ella, y en la sección *Semáforo* de W.Control, están el color general (el peor de todos) y quién ha puesto cada uno. La pestaña de ajustes lleva un punto del color general mientras no sea verde. Con *A verde* o *Todos a verde* lo quita, y al jugador se le avisa. Si el GM no estaba conectado, lo ve al entrar. Un color de hace más de 8 horas, de otra sesión, ya no cuenta.

**Votaciones.** Cualquiera empieza una con el botón *Votación*, debajo del semáforo, o en el chat:

- `/voto ¿Descansamos aquí?` pregunta sí o no.
- `/voto ¿Por dónde vamos? | El puente | El bosque | Nos volvemos` pone opciones propias, hasta ocho.

Se abre una ventana a todos, y queda en el chat. Se ve quién ha votado cada cosa y quién falta. El voto se cambia o se quita pulsando otra vez, hasta que termina quien la empezó o el GM. Si hay empate, lo dice. En los ajustes, cada jugador puede quitar la ventana y votar solo desde el chat. Para votar tiene que haber un GM conectado.
