// Barra del puntaje biométrico contra el umbral (lo que se muestra en la demo)
export default function MedidorPuntaje({ puntaje, umbral }) {
  if (puntaje == null) return null;
  const paso = puntaje >= umbral;
  return (
    <div style={{ margin: '14px 0' }}>
      <div className="puntaje">{puntaje} % <small style={{ fontSize: 14 }}>{paso ? 'supera' : 'no alcanza'} el umbral de {umbral} %</small></div>
      <div className="medidor" aria-hidden="true">
        <div className="relleno" style={{ width: `${Math.min(100, puntaje)}%`, background: paso ? 'var(--verde)' : 'var(--rojo)' }} />
        <div className="marca" style={{ left: `${umbral}%` }} />
      </div>
    </div>
  );
}
