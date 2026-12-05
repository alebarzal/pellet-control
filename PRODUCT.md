# Pellet Control — contexto de producto

**Qué es:** aplicación web personal para controlar existencias, compras y consumo de pellets de una vivienda con caldera Domusa Bioclass iC DX 18 (17,6 kW; depósito de reserva S de 370 L / 240 kg, unas 67 h a potencia nominal ≈ 3,6 kg/h; aviso de vaciado del cenicero a los 750 kg de pellet).

**Usuario:** propietario de la vivienda. La abre en el móvil o el portátil, en casa, durante la temporada de calefacción. Visitas cortas y frecuentes: ver cuánto queda, registrar una compra o una recarga en segundos, saber cuánto gasta.

**Modo:** Operate. Escaneabilidad y rapidez por encima de la expresión; la marca vive en los detalles (paleta, ilustración 3D de la instalación, tipografía).

**Principios de producto**
- Stock almacenado, pellet introducido en la tolva y consumo real son magnitudes distintas. Nunca se deducen unas de otras sin datos.
- No se inventan consumos: niveles aproximados (lleno/medio/bajo/vacío) no producen cifras de consumo.
- Cuando falta información, se explica qué dato falta.
- Las proyecciones se distinguen visualmente de los datos reales.

**Tono:** español de España, directo, sin jerga.

**Supuestos (inferidos del brief, no confirmados):** el saco pesa 15 kg; la temporada va del 1 de octubre al 31 de mayo (SEASON_END_MONTH_DAY en src/domain/consumption.ts).
