# Validació del flux de l'organitzador (v3)

No promoure Preview a producció sense validar. La migració 004 crea taules i RPC v3 independents; v1 i v2 queden intactes. Les sessions anteriors no es migren. El nombre esperat inclou l'organitzador. Cada jugador confirma presència a cada tast; en arribar al nombre esperat s'obre automàticament el qüestionari. L'organitzador pot començar amb els presents i excloure un jugador pendent al tancament. El codi privat d'organitzador és una credencial; no compartir-lo, es renova quan es recupera des d'un altre compte anònim. El dispositiu anterior perd l'accés d'organitzador. En producció el QR apunta a l'enllaç públic de la sessió; en Preview pot caldre el permís de Vercel.

## Prova observable
1. Crear sessió, guardar codi privat, preparar un tast amb 1 participant. Llançar, respondre com a jugador, lliurar mòbil al cellerista, confirmar cellerista, revelar, veure resultats i iniciar tast següent. No canviar d'enllaç ni de rol manualment.
2. Preparar tast amb 3 participants; dos dispositius nous obren el QR, entren amb àlies i confirmen presència. El qüestionari només s'obre en arribar a 3. Abans de revelar no es poden veure les respostes. Confirmar jugador/cellerista, esperar altres respostes, revelar. Verificar gràfics, marcador i segona ronda amb el mateix enllaç.
3. Un jugador absent no ha de comptar a la següent ronda. Començar amb els presents i excloure un jugador pendent durant tancament si cal. No es pot excloure l'organitzador o qui ja ha confirmat.
4. Recarregar a les quatre fases; l'estat i les respostes confirmades es recuperen. Les respostes no confirmades no es garanteixen després de tancar/recarregar.
5. Recuperar sessió en navegador nou amb codi privat, verificar que conserva identitat i historial i que l'anterior propietari perd els permisos; guardar el nou codi. Verificar que un jugador no pot iniciar/revelar ni llegir el codi privat.
6. Verificar accés públic sense registre Vercel amb dispositiu extern abans de l'ús real; després de publicar, crear sessió de producció i verificar el QR del domini públic. Les sessions i cookies del Preview no es traslladen automàticament.

Retorn: recuperar desplegament anterior; cap modificació de les taules o funcions v1/v2. No esborrar dades v3 per revertir.
