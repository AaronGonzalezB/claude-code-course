// Versión mínima del patrón de Open MCT: un plugin registra objetos (qué se mide, con
// nombre y unidad) y proveedores (quién consigue los datos). La pantalla solo habla con esta API.
export function createTelemetry() {
  const objects = [], providers = [];
  const find = (ability, object) => providers.find((p) => p[ability]?.(object));
  const api = {
    objects,
    install(plugin) { plugin(api); return api; },
    addObject(object) { objects.push(object); },
    addProvider(provider) { providers.unshift(provider); },
    // Historia: promesa con la lista de datos, ordenada por tiempo.
    async request(object) {
      const provider = find('supportsRequest', object);
      if (!provider) throw new Error(`Nadie entrega la historia de ${object.name}`);
      return provider.request(object);
    },
    // En vivo: llama a callback con cada dato nuevo y devuelve la función para cancelar.
    subscribe(object, callback) {
      return find('supportsSubscribe', object)?.subscribe(object, callback) ?? (() => {});
    },
    // Campo de tiempo ('domain') o de medida ('range') de un objeto.
    field: (object, hint) => object.telemetry.values.find((v) => v.hints[hint]),
  };
  return api;
}
