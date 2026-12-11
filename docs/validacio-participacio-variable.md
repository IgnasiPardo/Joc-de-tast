# Validació de la participació variable

La migració 003 crea taules i funcions v2 independents. No altera ni elimina dades o funcions v1. La versió anterior continua utilitzant tast-session i les funcions originals; v2 utilitza tast-session-v2 i enllaços nous. Les sessions v1 no es migren. Executar 003 una sola vegada, abans d'obrir la previsualització. No executar 001 o 002 de nou.

## Proves a la previsualització (no producció)
- Crear una sessió v2 individual, iniciar amb un jugador, confirmar jugador i celler, revelar i comprovar resultat i mitjana.
- Incorporar dos jugadors amb l'enllaç; crear una ronda amb dos seleccionats i un no seleccionat. Només els seleccionats poden respondre; el no seleccionat espera. Revelació bloquejada fins a totes les respostes i celler.
- Excloure un participant pendent durant una ronda; comprovar que deixa de bloquejar la revelació i que torna a estar disponible a la ronda següent. No es pot excloure un participant que ja ha confirmat ni l'últim participant.
- Incorporar un jugador després d'iniciar la ronda; ha d'esperar la següent. Verificar que la classificació només inclou participants i que l'acumulat divideix per les rondes efectivament disputades; una ronda absent no val zero.
- Comprovar una ronda de més de cinc jugadors, gràfics amb desplaçament horitzontal si cal, i recàrrega sense canviar d'àlies.
- Verificar que les respostes es mantenen ocultes fins a revelar i que cancel·lar una ronda no suma puntuació.
- Comprovar la versió de producció v1 amb el desplegament estable (no alterar sessions existents). No promoure la branca fins a validar.

Retorn: recuperar el desplegament v1 i conservar la migració additiva. Les dades v1 continuen al seu lloc; les dades v2 queden separades i no s'han d'eliminar per fer el retorn.
