/**
 * Filtro de visibilidad con estilo para las zonas recordadas: desaturadas y atenuadas.
 * Extiende el filtro nativo y solo cambia el color de lo explorado cuando aftiOn está activo.
 */
export function createFogFilterClass(Base) {
  return class AftiVisibilityFilter extends Base {
    static get defaultUniforms() {
      return { ...super.defaultUniforms, aftiOn: false, aftiSat: 0.2, aftiBright: 0.5 };
    }

    static _createFragmentShader(options) {
      let src = super._createFragmentShader(options);
      if (options?.persistentVision) return src;
      const decl = "uniform vec3 unexploredColor;";
      const explored = /vec4 explored = vec4\(min\(\(exploredColor \* reflec\) \+ \(baseColor\.rgb \* exploredColor\), vec3\(1\.0\)\), 0\.5\);/;
      if (!src.includes(decl) || !explored.test(src)) {
        console.warn("AFTI | B.Fog: el shader nativo cambió; se usa el estilo de Foundry.");
        return src;
      }
      src = src.replace(decl, `${decl}\n    uniform bool aftiOn;\n    uniform float aftiSat;\n    uniform float aftiBright;`);
      src = src.replace(explored, m => `${m}
      if ( aftiOn ) {
        float g = dot(baseColor.rgb, vec3(0.299, 0.587, 0.114));
        explored = vec4(mix(vec3(g), baseColor.rgb, aftiSat) * aftiBright, 1.0);
      }`);
      return src;
    }
  };
}
