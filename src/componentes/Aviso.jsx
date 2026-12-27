// Mensaje de estado (error, ok o información) con el estilo del tema
export default function Aviso({ tipo = 'info', children }) {
  if (!children) return null;
  return <div className={`aviso ${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>{children}</div>;
}
