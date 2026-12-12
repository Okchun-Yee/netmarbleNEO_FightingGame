// 환경 확인용 임시 화면: 리소스 로딩과 애니메이션 재생이 되는지만 본다.
// 게임 구현을 시작하면 이 파일의 내용은 교체한다.
import * as THREE from 'three';
import { loadModel } from './render/resources.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 3));

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 1.4, 4);
camera.lookAt(0, 0.9, 0);

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

const gltf = await loadModel('Characters/nino_swordsman/nino_swordsman.glb');
scene.add(gltf.scene);

const mixer = new THREE.AnimationMixer(gltf.scene);
mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'idle')).play();

let last = performance.now();
renderer.setAnimationLoop((now) => {
  mixer.update((now - last) / 1000);
  last = now;
  renderer.render(scene, camera);
});
