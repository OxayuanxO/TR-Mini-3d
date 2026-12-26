// One material for every vehicle: plain diffuse light plus a cheap mirror of the sky, so glass and stainless steel read as glass and steel.
import { Color, DoubleSide, MeshLambertMaterial, Vector3, type Texture } from 'three';
export interface Look {
  eye: { value: Vector3 };
  sky: { value: Color };
  rim: { value: Color };
  land: { value: Color };
  night: { value: number };
}
export const makeLook = (): Look => ({
  eye: { value: new Vector3(0, 0, 100) },
  sky: { value: new Color('#8fb6d6') },
  rim: { value: new Color('#f3f7f8') },
  land: { value: new Color('#6d7671') },
  night: { value: 0 },
});
const DAY = { sky: new Color('#8fb6d6'), rim: new Color('#f3f7f8'), land: new Color('#6d7671') },
  NIGHT = { sky: new Color('#16232c'), rim: new Color('#5b7280'), land: new Color('#1a2226') },
  LOW = { sky: new Color('#6f86a8'), rim: new Color('#ffc794') };
/** `night` from 0 (day) to 1; `low` is how strongly a low sun colours the sky. Windows and lamps come on with the dark. */
export function setNight(l: Look, night: number, low = 0) {
  l.night.value = night;
  l.sky.value.lerpColors(DAY.sky, NIGHT.sky, night).lerp(LOW.sky, low * 0.5);
  l.rim.value.lerpColors(DAY.rim, NIGHT.rim, night).lerp(LOW.rim, low * 0.8);
  l.land.value.lerpColors(DAY.land, NIGHT.land, night);
}
export function carMaterial(look: Look, letters: Texture, ghost = false) {
  const m = new MeshLambertMaterial({
    vertexColors: true,
    map: letters,
    side: DoubleSide,
    alphaTest: 0.45,
    ...(ghost ? { transparent: true, opacity: 0.36, depthWrite: false, alphaTest: 0.1 } : {}),
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        'attribute vec4 fx;\n#ifdef USE_INSTANCING\nattribute vec4 ends;\n#endif\nvarying vec3 vFx; varying vec3 vAt; varying vec3 vOut; varying float vDeep;\n#include <common>',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float code = floor(fx.z * 255.0 / 40.0 + 0.5); vec2 both = vec2(1.0, 2.0); vDeep = 0.0; vec3 carN = normal;
        #ifdef USE_INSTANCING
          // door leaves: plug doors move out and along the side, sliding ones go into the wall, hinged ones swing in. ends.w: above 0 the left side is open, below 0 the right
          int hang = int(fx.w * 255.0 / 40.0 + 0.5);
          if (hang > 0) {
            float wall = hang > 3 ? -1.0 : 1.0, open = clamp(ends.w * wall, 0.0, 1.0), way = uv.y > 0.5 ? 1.0 : -1.0, far = uv.x * 2.0; int how = hang > 3 ? hang - 3 : hang;
            if (how == 1) { transformed.y += wall * 0.075 * smoothstep(0.0, 0.22, open); transformed.x += way * far * smoothstep(0.14, 1.0, open); }
            else if (how == 2) { transformed.y -= wall * 0.06 * smoothstep(0.0, 0.05, open); transformed.x += way * far * smoothstep(0.0, 1.0, open); }
            else { float a = 1.5 * smoothstep(0.0, 1.0, open); transformed.x += way * far * (1.0 - cos(a)); transformed.y -= wall * far * sin(a); }
          }
        #endif
        #ifdef USE_MAP
          if (fx.w > 0.1) vMapUv = vec2(0.001);
        #endif
        vec4 carAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          carAt = instanceMatrix * carAt; carN = mat3(instanceMatrix) * carN; both = ends.xy; vDeep = ends.z;
        #endif
        // lamps: 0 = not a lamp, 1 = dark, 2 = white, 3 = red. The front of a train shows white, its tail red. State 3 has the headlights off and leaves the light bar on.
        float state = code > 3.5 ? both.y : both.x, kind = code > 3.5 ? code - 3.0 : code;
        vFx = vec3(fx.xy, code < 0.5 ? 0.0 : (state == 1.0 && kind != 2.0) || (state == 3.0 && kind == 3.0) ? 2.0 : state == 2.0 && kind != 1.0 ? 3.0 : 1.0);
        vAt = (modelMatrix * carAt).xyz; vOut = mat3(modelMatrix) * carN;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        'varying vec3 vFx; varying vec3 vAt; varying vec3 vOut; varying float vDeep; uniform vec3 eye, sky, rim, land; uniform float night;\n#include <common>',
      )
      .replace(
        '#include <opaque_fragment>',
        `
        if (vFx.z > 0.5) outgoingLight *= vFx.z > 2.5 ? vec3(0.95, 0.1, 0.12) : vFx.z > 1.5 ? vec3(1.0) : vec3(0.34, 0.36, 0.38);
        vec3 toEye = normalize(eye - vAt), facing = normalize(vOut); if (dot(facing, toEye) < 0.0) facing = -facing;
        vec3 bounce = reflect(-toEye, facing);
        vec3 seen = bounce.z > 0.0 ? mix(rim, sky, smoothstep(0.0, 0.75, bounce.z)) : mix(rim * 0.8, land, smoothstep(0.0, 0.22, -bounce.z));
        float edge = pow(1.0 - clamp(dot(facing, toEye), 0.0, 1.0), 3.0);
        outgoingLight = mix(outgoingLight, seen, clamp(vFx.x * (0.05 + 0.95 * edge), 0.0, 1.0));
        float dusk = max(night, vDeep), lit = vFx.z > 0.5 && vFx.z < 1.5 ? 0.0 : vFx.y * 2.0;
        outgoingLight += lit > 1.05 ? (vFx.z > 2.5 ? vec3(0.9, 0.05, 0.08) : diffuseColor.rgb) * (lit - 1.0) * (0.55 + 0.6 * dusk) : vec3(1.0, 0.78, 0.48) * lit * dusk * 0.62;
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `car${ghost ? 1 : 0}`;
  return m;
}
