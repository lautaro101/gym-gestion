-- Opcional: la función crea esta tabla sola la primera vez. Sirve si preferís crearla a mano en la consola de D1.
CREATE TABLE IF NOT EXISTS datos (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  rev INTEGER NOT NULL,
  actualizado TEXT NOT NULL,
  por TEXT
);
