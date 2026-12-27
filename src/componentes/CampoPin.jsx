// PIN de firma (S2): solo dígitos, entre 6 y 12
export default function CampoPin({ valor, alCambiar, etiqueta = 'PIN de firma', id = 'pin' }) {
  return (
    <>
      <label className="etiqueta" htmlFor={id}>{etiqueta}</label>
      <input id={id} className="campo" type="password" inputMode="numeric" autoComplete="off" maxLength={12}
        value={valor} onChange={(e) => alCambiar(e.target.value.replace(/\D/g, ''))} placeholder="6 a 12 dígitos" />
    </>
  );
}
