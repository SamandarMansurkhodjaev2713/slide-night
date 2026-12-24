import { Color, type IUniform, Texture, Vector3, Vector4 } from 'three';

/** Uniforms every material shares by reference: change the slide once and the whole room follows. */
export class Light {
  readonly zone = Array.from({ length: 6 }, () => new Color(0, 0, 0));
  readonly uniforms: Record<string, IUniform> = {
    uZone: { value: this.zone },
    uLamp: { value: new Color(0, 0, 0) },
    uMoon: { value: new Color(0.1, 0.17, 0.34) },
    uLeak: { value: new Color(0, 0, 0) },
    uSlide: { value: new Texture() },
    uRect: { value: new Vector4(0, 1.42, 1.05, 0.7) },
    uCrop: { value: new Vector4(0, 0, 1, 1) },
    uWall: { value: -2.55 },
    uLens: { value: new Vector3(0.2275, 0.87, 0.968) },
    uGain: { value: 1.3 },
    uTime: { value: 0 },
    uHand: { value: new Texture() },
    uHandOn: { value: 0 },
    uDrop: { value: 0 },
    uShutter: { value: 0 },
    /** Where the drum stands, in teeth: with the shutter closed its shadow crosses the room. */
    uTeeth: { value: 0 },
  };

  /** One shared slot, typed at the call site. */
  set(name: string, value: number): void {
    const slot = this.uniforms[name];
    if (slot) slot.value = value;
  }

  color(name: 'uLamp' | 'uMoon' | 'uLeak'): Color {
    return this.uniforms[name]?.value as Color;
  }

  rect(): Vector4 {
    return this.uniforms['uRect']?.value as Vector4;
  }

  crop(): Vector4 {
    return this.uniforms['uCrop']?.value as Vector4;
  }
}
