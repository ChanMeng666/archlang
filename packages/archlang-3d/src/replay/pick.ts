/** Pointer rays for the settled scene: they hit only what the camera draws. */
import { type PerspectiveCamera, type Raycaster, Vector2, Vector3 } from "three";

const forward = new Vector3();

/** Give `ray`, which starts at the camera, the camera's own near and far planes. */
export function clipToCamera(ray: Raycaster, camera: PerspectiveCamera): void {
  // Clipping planes are perpendicular to the lens axis. Raycaster distances
  // are radial, so an off-centre ray travels further before hitting each one.
  const cosine = camera.getWorldDirection(forward).dot(ray.ray.direction);
  ray.near = camera.near / cosine;
  ray.far = camera.far / cosine;
}

/** Aim `ray` through the point `x`, `y` of the picture, as fractions from its top left. */
export function aimRay(ray: Raycaster, camera: PerspectiveCamera, x: number, y: number): void {
  ray.setFromCamera(new Vector2(2 * x - 1, 1 - 2 * y), camera);
  clipToCamera(ray, camera);
}
