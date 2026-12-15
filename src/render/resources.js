import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// path는 resources/ 기준 경로이며 src/data/resources.json에 등록돼 있어야 한다.
// 빌드 결과에서는 HTML에 포함된 데이터(gzip + base64)를, 개발 서버에서는 /resources/ 를 읽는다.
export async function loadBytes(path) {
  const embedded = document.querySelector(`script[data-resource="${path}"]`);
  if (embedded) {
    const zipped = Uint8Array.from(atob(embedded.textContent), (c) => c.charCodeAt(0));
    const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }

  const response = await fetch(`/resources/${path}`);
  if (!response.ok) {
    throw new Error(`리소스를 읽지 못했습니다 (src/data/resources.json 등록 확인): ${path}`);
  }
  return response.arrayBuffer();
}

const gltfLoader = new GLTFLoader();

export async function loadModel(path) {
  return gltfLoader.parseAsync(await loadBytes(path), '');
}

export async function loadJson(path) {
  return JSON.parse(new TextDecoder().decode(await loadBytes(path)));
}

// image.decode()는 탭이 화면에 보이지 않으면 끝나지 않을 수 있어 load 이벤트를 쓴다.
export async function loadImage(path) {
  const image = new Image();
  const loaded = new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error(`이미지를 열지 못했습니다: ${path}`));
  });
  image.src = URL.createObjectURL(new Blob([await loadBytes(path)]));
  await loaded;
  return image;
}

// 도트가 번지지 않게 Nearest 필터로 읽는다.
export async function loadTexture(path) {
  const texture = new THREE.Texture(await loadImage(path));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
