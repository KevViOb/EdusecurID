# Deficiencias conocidas de EduSecurID

Lista para la defensa. Las 12 primeras vienen del plan técnico (§8). De la 13 a la 16 salieron de la revisión QA de la fase 4 y se dejaron a propósito por la demo.

1. **RSA de 1024 bits está desaconsejado** por NIST desde hace años. Se usa porque lo exige el curso. En producción serían 3072 bits o curvas elípticas.
2. **La biometría no detecta vida** (ISO/IEC 30107-3). Una foto, un audio grabado o una firma calcada pueden pasar, sobre todo con los umbrales bajos de la demo.
3. **Los umbrales son bajos** (35/50/40) para que funcione por Teams, y eso sube los falsos aceptados. Se calibran con pocas personas.
4. **La firma dibujada no es una firma digital certificada.** La validez la da la firma RSA, y aun así no hay autoridad certificadora.
5. **No hay autoridad certificadora ni sello de tiempo.** Las llaves públicas se confían porque están en nuestra base de datos.
6. **El PIN es corto.** Quien obtenga la privada cifrada de un usuario puede intentar adivinar el PIN fuera de línea. Las 1.200.000 iteraciones lo frenan, pero no lo impiden.
7. **El Auditor es un punto único de confianza.** Crea usuarios, recupera contraseñas y ajusta umbrales.
8. **La clave maestra vive en las variables de entorno de Netlify**, no en un HSM.
9. **El plan es gratuito.** Supabase pausa el proyecto tras 7 días sin uso, las funciones tienen límites de tiempo y de invocaciones, y no hay límite de tasa por IP. Por eso la página pública de verificación se puede consultar sin límite, y cada consulta queda en la bitácora.
10. **El PDF no lleva las firmas incrustadas** (PAdES). La verificación depende de la página pública.
11. **El bloqueo de 1 minuto es solo para la demo.** En producción sería más largo y progresivo.
12. **Un auditor que aún no registró su voz** entra la primera vez solo con contraseña para poder registrarla. Queda en la bitácora (`sin_factor: true`).
13. **La contingencia (plan B, D6) hace opcional la biometría** para quien ya tiene sesión y PIN. Dos fallos (incluido «la cámara no detectó rostro») la habilitan. Queda marcada en la bitácora y en la aprobación.
14. **El 423 de cuenta bloqueada revela que el correo existe.** Se dejó así porque la demo muestra el bloqueo. Un correo inexistente nunca se bloquea.
15. **El puntaje biométrico se muestra al fallar** (es parte de la demo). Un atacante podría usarlo para ajustar poco a poco características falsas. En producción solo se diría «no coincide».
16. **La firma usa una rejilla de 32 × 32 y la voz 30 rasgos.** Es una biometría simple, no un sistema de reconocimiento de hablante validado (igual advierte el código del profesor).
