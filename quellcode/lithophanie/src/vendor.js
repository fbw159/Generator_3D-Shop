// Fremdbibliotheken für die Oberfläche (werden verkleinert eingebunden):
// three.js (MIT-Lizenz, © three.js authors) und Manifold (Apache-2.0, © Emmett Lalish und Mitwirkende)
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Group, Mesh, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight, AmbientLight, PointLight,
  DataTexture, CanvasTexture, SRGBColorSpace, LinearSRGBColorSpace, ACESFilmicToneMapping, NoToneMapping,
  NeutralToneMapping, RGBAFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping,
  DoubleSide, FrontSide, BackSide, Vector2, Vector3, Box3, Sphere, PlaneGeometry, CircleGeometry, RingGeometry,
  LineSegments, LineBasicMaterial, Matrix4, Object3D, MathUtils, Float32BufferAttribute, Uint32BufferAttribute,
  SphereGeometry, CylinderGeometry, BoxGeometry, ShaderMaterial, AdditiveBlending, Fog, RepeatWrapping, Raycaster,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import ManifoldModule from 'manifold-3d';

export const THREE = {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Group, Mesh, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight, AmbientLight, PointLight,
  DataTexture, CanvasTexture, SRGBColorSpace, LinearSRGBColorSpace, ACESFilmicToneMapping, NoToneMapping,
  NeutralToneMapping, RGBAFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping,
  DoubleSide, FrontSide, BackSide, Vector2, Vector3, Box3, Sphere, PlaneGeometry, CircleGeometry, RingGeometry,
  LineSegments, LineBasicMaterial, Matrix4, Object3D, MathUtils, Float32BufferAttribute, Uint32BufferAttribute,
  SphereGeometry, CylinderGeometry, BoxGeometry, ShaderMaterial, AdditiveBlending, Fog, RepeatWrapping, Raycaster,
};
export { OrbitControls, ManifoldModule };
