import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// path는 resources/ 기준 경로이며 src/data/resources.json에 등록돼 있어야 한다.
// 빌드 결과에서는 HTML에 포함된 base64를, 개발 서버에서는 /resources/ 를 읽는다.
export async function loadBytes(path) {
  const embedded = document.querySelector(`script[data-resource="${path}"]`);
  if (embedded) {
    return Uint8Array.from(atob(embedded.textContent), (c) => c.charCodeAt(0)).buffer;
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
