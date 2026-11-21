import {useEffect, useRef, useState} from 'react';
import {Scene, PerspectiveCamera, OrthographicCamera, WebGLRenderer, Mesh, BoxGeometry, MeshBasicMaterial, Group, Raycaster, InstancedMesh, Matrix4} from 'three';
import {documentThreeObject} from './three-description.js';
import {defineObjectSource} from '@dancingai/inspection/objects';
import {inspectThree} from '@dancingai/inspection/canvas';

export function ThreeExample() {
  const container = useRef<HTMLDivElement>(null), controls = useRef<{zoom(): void; projection(): void; update(): void; remove(): void; unregister(): void} | undefined>(undefined);
  const [clicks, setClicks] = useState(0), [registered, setRegistered] = useState(true), [error, setError] = useState('');
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    try {
      const scene = new Scene(), renderer = new WebGLRenderer({antialias: true});
      let camera: PerspectiveCamera | OrthographicCamera = new PerspectiveCamera(45, 440/270, .1, 100);
      camera.position.set(0, 0, 6); renderer.setSize(440, 270); renderer.setClearColor('#f1f5fa'); container.current!.append(renderer.domElement);
      const group = new Group(); group.name = 'Three 分组';
      const geometry = new BoxGeometry(1.4, 1.1, .6), material = new MeshBasicMaterial({color: '#537ab0'});
      const rectangle = defineObjectSource(new Mesh(geometry, material)); rectangle.name = 'Three 前景模型'; rectangle.rotation.set(.2, .35, .1); rectangle.position.x = -.8;
      const backgroundGeometry = new BoxGeometry(2, 1.7, .2), backgroundMaterial = new MeshBasicMaterial({color: '#c5d5e9'});
      const background = defineObjectSource(new Mesh(backgroundGeometry, backgroundMaterial)); background.position.set(-.8, 0, -.7); background.name = 'Three 底层模型';
      const instanceGeometry = new BoxGeometry(.5, .5, .5), instanceMaterial = new MeshBasicMaterial({color: '#8a6d9d'});
      const instances = new InstancedMesh(instanceGeometry, instanceMaterial, 2); instances.name = 'Three 实例模型';
      instances.setMatrixAt(0, new Matrix4().makeTranslation(1.25, .6, 0)); instances.setMatrixAt(1, new Matrix4().makeTranslation(1.25, -.6, 0));
      for (const object of [scene,group,rectangle]) documentThreeObject(object);
      group.add(background, rectangle, instances); scene.add(group);
      defineObjectSource(rectangle, {kind:'render',name:'Three scene render'}); renderer.render(scene, camera);
      const businessClick = () => setClicks(value => value + 1); renderer.domElement.addEventListener('pointerdown', businessClick);
      const lease = inspectThree({scene, camera: () => camera, renderer, raycaster: new Raycaster()}, {label: 'Three 画布'}); let zoomed = false;
      controls.current = {zoom() {zoomed = !zoomed; camera.position.set(zoomed ? .5 : 0, zoomed ? .2 : 0, zoomed ? 5 : 6); camera.lookAt(0, 0, 0); renderer.render(scene, camera);},
        projection() {const previous = camera; camera = camera instanceof PerspectiveCamera ? new OrthographicCamera(-3.6, 3.6, 2.21, -2.21, .1, 100) : new PerspectiveCamera(45, 440/270, .1, 100);
          camera.position.copy(previous.position); camera.quaternion.copy(previous.quaternion); renderer.render(scene, camera);},
        update() {material.color.set('#a9575b'); rectangle.scale.x = 1.15; renderer.render(scene, camera);}, remove() {rectangle.removeFromParent(); renderer.render(scene, camera);}, unregister() {lease.dispose(); setRegistered(false);}};
      Reflect.set(window, '__threeExample', {scene, get camera() {return camera;}, renderer, rectangle, instances, background, group, lease});
      cleanup = () => {lease.dispose(); renderer.domElement.removeEventListener('pointerdown', businessClick); renderer.dispose(); renderer.domElement.remove();
        for (const resource of [geometry, material, backgroundGeometry, backgroundMaterial, instanceGeometry, instanceMaterial]) resource.dispose(); Reflect.deleteProperty(window, '__threeExample');};
    } catch (cause) {setError(String(cause));}
    return () => cleanup?.();
  }, []);
  return <section><h2>Three.js</h2><p>相机、射线、遮挡与实例模型。业务点击：<output data-testid="three-clicks">{clicks}</output></p>
    <div className="canvas-host" ref={container} data-testid="three-host"/>{error && <p role="alert">{error}</p>}
    <div className="actions"><button onClick={() => controls.current?.zoom()}>移动 Three 相机</button><button onClick={() => controls.current?.projection()}>切换 Three 投影</button><button onClick={() => controls.current?.update()}>修改 Three 属性</button><button onClick={() => controls.current?.remove()}>删除 Three 对象</button><button disabled={!registered} onClick={() => controls.current?.unregister()}>注销 Three</button></div>
  </section>;
}
