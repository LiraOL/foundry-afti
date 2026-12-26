# Cambios

## 1.0.0 — 2026-12-26

### Tak, módulo nuevo

- **El juego de mesa Tak,** de James Ernest y Patrick Rothfuss, en tableros de 3×3 a 8×8. Se juega contra otro jugador, contra el ordenador (tres niveles), contra un PNJ o entre dos personas en la misma pantalla. Es una versión no oficial, con dibujos y textos propios.
- **La partida va en el chat:** los demás la abren para mirar, y se puede cerrar y seguir otro día. Empieza con `/tak`, con un botón de la barra lateral o desde *Más* en el móvil.
- **PNJ que juegan:** el GM lo activa en la ficha, con su nivel y lo que se apuesta. Los jugadores le retan con doble clic en el token, y el GM puede jugar por él.
- **Apuestas** con el dinero de Wallet, que se cobran al empezar y se devuelven si hay tablas o se anula la partida.
- Reglas explicadas con dibujos, repaso de las jugadas, deshacer, tablas, revancha con puntos, tres aspectos de tablero, vista desde arriba y partida entera con el teclado.
- Acción *Jugar a Tak* para los eventos de B.Interact, y sección en W.Control.

### Safety, módulo nuevo

- **Semáforo:** debajo del botón *Afti Tools* de la barra lateral hay tres botones, verde, amarillo y rojo, para que cada jugador diga cómo está. Solo lo ve el GM, que recibe un aviso con cada cambio a amarillo o a rojo; con el rojo se le abre la ventana con el estado general y quién ha puesto qué. Desde ahí pone a uno o a todos en verde.
- **Votaciones:** cualquiera, jugador o GM, pregunta algo al grupo, con *sí o no* o con hasta ocho opciones propias. Se vota en la ventana que se abre o en el chat, se ve quién vota qué y se puede cambiar el voto hasta que termine. También con `/voto ¿Descansamos?` o `/voto ¿Por dónde? | Puente | Bosque`.
- Las dos cosas están también en la interfaz para móvil, y el semáforo en W.Control.

### Loot

- **Objetos misteriosos:** el GM elige el nombre, la descripción y la imagen que ven los jugadores, y cuándo se descubre lo que es: al usarlo, al ponérselo o cuando él lo revele. Al usarlo se revela, hace su efecto y sale en el chat. El GM ve siempre el nombre de verdad al lado. Se prepara desde la ficha del objeto, el inventario, un cofre, un enemigo o una tienda.
- Un objeto sin identificar ya no se junta en la mochila con otro igual que sí lo está, ni sale su nombre de verdad en los mensajes y el registro del botín y de las tiendas.

### Interfaz para móvil

- **Volar y trepar:** quien tiene velocidad de vuelo o de trepar ve, junto a las flechas, una columna para subir y bajar, con la altura a la que está. Al subir pasa a volar o a trepar, y gasta esa velocidad; al volver al suelo, anda otra vez. Los techos y los suelos de los niveles de Foundry lo paran, y no baja del suelo de su nivel.

### Afti Tools

- Los dos ajustes de la galería vuelven a tener nombre y explicación.

## 0.5.0 — 2026-12-13

### Lectern

- **Tinta mágica:** solo la leen quienes tengan activo *Detectar magia*, *Ver lo invisible* o *Visión verdadera*, o visión verdadera en la ficha. Para los demás, la página parece en blanco. En un libro puede ser todo el libro o solo algunos pasajes; en el diario se escribe con el frasco de tinta mágica, y quien escribe la ve muy tenue para poder moverla o borrarla.
- **Compendio de tintas y diarios:** al activar Lectern se crea el compendio *Lectern: tintas y diarios*, con los frascos de tinta y un diario en blanco listos para arrastrar a una tienda o a un personaje.
- **Relámpagos:** el destello de un relámpago ya no deja leer.

### B.Hide

- **Atravesar a alguien escondido:** una criatura escondida bloquea el paso como cualquier enemigo, salvo que el GM la marque como *Se puede atravesar* (en el techo, volando alto…). Quien choca con ella sin verla se para delante, y el GM decide en cada criatura qué pasa: que se le pregunte, que la descubra o que siga escondida.

### B.Interact

- **Cofres con llave:** los cofres se cierran con llave igual que las puertas.
- **Compendio de llaves:** cada llave que se crea, de una puerta o de un cofre, va al compendio *Llaves* del mundo, para darla a un personaje o ponerla en un botín o una tienda.

### W.Clock

- **El descanso largo acaba con los efectos temporales:** al terminar un descanso largo, desde W.Clock o desde la ficha, se quitan los efectos que duran 24 horas o menos, como *Armadura de mago*, *Ayuda* o *Bendición*. Si *Ayuda* subía los puntos de golpe máximos, los actuales bajan con ellos. Los efectos sin duración se quedan. Se quita en los ajustes o en la ventana del descanso.

### CallGM

- **Avisos del GM:** en la lista de llamadas, el GM escribe un aviso para todos o para un jugador, sin que nadie haya llamado. Le sale en pantalla y queda en el chat, en privado si es para uno.

### Shopy

- **Idioma del tendero:** a quien no lo habla se le cobra un porcentaje más y se le paga menos. Se elige el idioma o *El que habla en TalkTo*, y el jugador ve por qué le sale más caro.
- **Reputación en cada tienda:** cada tienda puede tener su propio porcentaje para *Desconfiado*, *Amistoso* y *Aliado*; si se dejan vacíos, se usa la tabla de Rep. Vale al comprar y al vender.
- Una tienda nunca paga por un objeto más de lo que cobraría por él, aunque no lo tenga a la venta.

## 0.4.0 — 2026-12-11

### Lectern, módulo nuevo

- **Libros que se leen como libros:** con tapa, guardas y hojas que se pasan. El GM los escribe en Foundry (cada página del diario empieza en una hoja nueva) o sube un PDF, mejor en A5. Un diario de Foundry que ya existe se convierte en libro desde su menú.
- **Tapas a medida:** título, autor, colores, material (cuero, tela, madera, metal o papel), adornos, tipo de letra e imagen. Un PDF puede usar su primera página como tapa.
- **Estanterías en el mapa:** el GM marca dónde están y les pone libros. Cuando los jugadores ven la zona, aparece un icono; de cerca, eligen un libro para leerlo o llevárselo a la mochila. El GM decide qué libros no se pueden sacar.
- **Hace falta luz:** a oscuras no se lee, con poca luz la página se ve oscura y con visión en la oscuridad se ve en blanco y negro. Junto a una antorcha o una hoguera, la página parpadea. La tinta que brilla se lee a oscuras, en todo el libro o en pasajes sueltos.
- **Idiomas con Polyglot:** quien no sabe el idioma de un libro ve el texto con sus letras, o las páginas de un PDF borrosas. También se puede escribir en un idioma solo una parte.
- **Diario del personaje:** una pestaña nueva en la ficha. Se toca donde se quiera para escribir, la pluma dibuja a mano, y todo se mueve y cambia de tamaño. Se añaden hojas al final, imágenes y otro idioma, y las páginas se enseñan a otros jugadores. Cada personaje empieza con un diario en blanco.
- **Tintas:** la negra siempre está; las de colores y la que brilla, mientras el personaje lleve el frasco. La biblioteca crea los frascos y diarios en blanco para ponerlos en las tiendas.
- **Pegar imágenes:** las imágenes que se muestran tienen una pluma en la cabecera para pegarlas en el diario.
- **En el móvil:** las estanterías cercanas salen entre los botones del mapa, y *Más → Diario* abre los libros y el diario, para leer y escribir.

### W.Weather

- **Relámpagos de noche:** cada relámpago deja ver la escena en color durante un segundo a los personajes que están al aire libre, tengan o no visión en la oscuridad. No queda en la niebla de guerra y no descubre a quien está escondido. Se quita en los ajustes.

## 0.3.0 — 2026-12-07

### Movimiento y visión

- **Distancia con colores (Núcleo):** al mover un token, la distancia sale en verde si le llega con su velocidad, en amarillo si tendría que correr y en rojo si no le llega ni corriendo. En combate, debajo del token se ve lo que lleva movido en el turno. Cada persona puede quitarlo en sus ajustes.
- **W.Light:** al anochecer y al amanecer, lo que ve cada personaje cambia poco a poco, en vez de golpe. Cada persona elige cuántos segundos dura.

### Trampas y mecanismos

- **B.Interact:** las trampas se editan con doble clic o clic derecho en el mapa.
- **B.Interact, opciones para los jugadores:** quien ha descubierto una trampa la pulsa y elige entre las opciones que el GM ha preparado: saltarla, desarmarla, examinarla… En cada una se pone la tirada, la dificultad (los jugadores no la ven), las herramientas que hacen falta o dan ventaja, y qué pasa al conseguirlo y al fallar. Valen también para cofres, palancas y otros objetos.
- **B.Interact:** al descubrir una trampa o un mecanismo se elige si lo ve solo quien lo encuentra o todo su grupo, y si basta la percepción pasiva o hace falta una tirada.
- **Acciones nuevas,** para trampas, objetos, puertas, rutinas y botones: que acudan las criaturas cercanas o una concreta, cambiar de rutina, empezar un combate y abrir una conversación.

### Escondidos

- **B.Hide:** se elige a mano quién ve siempre a una criatura escondida y quién no la ve nunca. Con *Elegir quién lo ve* no hay tirada: un paladín ve a su deidad y el resto no. Un jugador que se esconde elige quién le sigue viendo.
- **B.Hide:** una criatura escondida no sale en el orden de combate de quien no la ve.

### Rutinas (W.Auto)

- **Rutinas sin reloj:** cada una depende de la hora del mundo, del tiempo con la escena activa o del tiempo con un jugador en la escena. Al terminar, se repite, se queda como está o pasa a otra.
- **Varias rutinas por PNJ,** para cambiar de una a otra a mano o cuando algo le interrumpa.
- **Interrupciones:** ver a un personaje (a cualquiera, a los de un grupo, a unos concretos o a todos menos a esos), que salte una trampa, que se abra una puerta o recibir daño. Entonces el PNJ pasa a otra rutina, acude y vuelve, empieza un combate con los que se ven o abre una conversación.
- Los PNJ abren las puertas de su camino y las dejan como estaban, y rodean a quien se cruce.

### W.Control, galería y reloj

- **W.Control, fijar en columnas:** la chincheta deja cada sección en su columna, así que nada se mueve al abrir o cerrar las demás. Se elige el número de columnas y el alto de cada sección, y se guardan disposiciones con nombre.
- **W.Control, botones propios:** cada uno hace una lista de acciones, como sonar una alarma y mandar a los guardias a un sitio.
- **W.Control:** en *Dinero* se lee el nombre de cada personaje aunque la columna sea estrecha.
- **Afti Tools:** cada módulo tiene *Abrir*, *Ajustes* y *Desactivar*. Lo que no tiene ventana o ajustes sale en gris. Al desactivar uno, se avisa de los que lo necesitan.
- **W.Clock:** el GM elige qué ve cada jugador: la hora, interrogantes en la hora y la fecha, interrogantes en todo, solo la fase del día o nada.

### Interfaz para móvil

- **Puntos de paso:** con *Punto* se fijan casillas intermedias y *Ir* hace el recorrido entero. Se puede deshacer el último, y el camino usa los mismos colores que en el ordenador.
- Al tocar el mapa con la ficha abierta, la ficha se aparta y se prepara el camino. Antes no se podía elegir adónde moverse.
- El panel de las demás criaturas es más pequeño, y uno mismo se puede elegir como objetivo.
- Los objetivos marcados salen en una tira bajo el turno, y se quitan ahí mismo, de uno en uno o todos.
- Arriba sale la vida. La CA se añade al entrar en combate.
- Los botones de lo que hay cerca ya no enseñan cosas escondidas sin descubrir ni lo que está detrás de una pared. Si no caben todos, el último los despliega.
- El nombre de los personajes de los demás jugadores se ve siempre.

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
