// Lienzo de firma con eventos de puntero (mouse, lápiz o dedo). Expone limpiar() y el canvas por ref.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const ANCHO = 560;
const ALTO = 200;

const LienzoFirma = forwardRef(function LienzoFirma(_, ref) {
  const lienzo = useRef(null);
  const dibujando = useRef(false);

  function limpiar() {
    const c = lienzo.current.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, ANCHO, ALTO);
  }

  useImperativeHandle(ref, () => ({ lienzo: lienzo.current, limpiar }));
  useEffect(limpiar, []);

  function punto(evento) {
    const caja = lienzo.current.getBoundingClientRect();
    return [(evento.clientX - caja.left) * (ANCHO / caja.width), (evento.clientY - caja.top) * (ALTO / caja.height)];
  }

  function empezar(evento) {
    dibujando.current = true;
    lienzo.current.setPointerCapture(evento.pointerId);
    const c = lienzo.current.getContext('2d');
    c.beginPath();
    c.moveTo(...punto(evento));
  }

  function mover(evento) {
    if (!dibujando.current) return;
    const c = lienzo.current.getContext('2d');
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.strokeStyle = '#000';
    c.lineTo(...punto(evento));
    c.stroke();
  }

  return (
    <canvas ref={lienzo} width={ANCHO} height={ALTO} className="lienzo-firma" aria-label="Lienzo para firmar"
      onPointerDown={empezar} onPointerMove={mover} onPointerUp={() => { dibujando.current = false; }}
      onPointerLeave={() => { dibujando.current = false; }} />
  );
});

export default LienzoFirma;
