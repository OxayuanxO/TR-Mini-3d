// Darkness around a cab that is inside a tunnel. Tunnels are built in tunnel.ts, the overhead line in overhead.ts.
import {
  BackSide,
  BoxGeometry,
  CustomBlending,
  Mesh,
  MeshBasicMaterial,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  type Object3D,
} from 'three';

export class Lineside {
  private paint = new MeshBasicMaterial({
    color: '#0a0d0f',
    side: BackSide,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
  }); // blended by hand, so that it is still drawn before everything solid
  private gloom = new Mesh(new BoxGeometry(1600, 1600, 1600), this.paint);
  constructor(root: Object3D) {
    this.gloom.renderOrder = -50;
    this.gloom.frustumCulled = false;
    this.gloom.visible = false;
    root.add(this.gloom);
  }
  hide() {
    this.gloom.visible = false;
  }
  /** `under` is how much of the sky is shut out, 0 to 1. */
  draw(eye: number[], under: number) {
    this.gloom.visible = under > 0;
    this.paint.opacity = under;
    this.gloom.position.set(eye[0], eye[1], eye[2]);
  }
}
