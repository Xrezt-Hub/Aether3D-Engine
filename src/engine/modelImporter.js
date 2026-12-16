import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

// Session registry so imported models support Undo/Redo, Duplicate, and Asset Shelf spawning
const assetRegistry = new Map();
let importSeq = 1;

export function getImportedAssetsList() {
  return Array.from(assetRegistry.values());
}

export function getImportedAssetEntry(importId) {
  return assetRegistry.get(importId) || null;
}

function getExtension(filename = '') {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

function baseName(filename = 'ImportedModel') {
  return filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_\- ]+/g, '_').trim() || 'ImportedModel';
}

function normalizeModelRoot(rawObject, targetMaxSize = 4.2) {
  const wrapper = new THREE.Group();
  wrapper.add(rawObject);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rawObject);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    let scaleFactor = 1;
    if (maxDim > 0 && (maxDim > 10 || maxDim < 0.6)) {
      scaleFactor = targetMaxSize / maxDim;
    }

    rawObject.scale.multiplyScalar(scaleFactor);
    rawObject.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(rawObject);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());

    // Center X/Z at origin and rest bottom cleanly on Y = 0
    rawObject.position.x -= scaledCenter.x;
    rawObject.position.z -= scaledCenter.z;
    rawObject.position.y -= scaledBox.min.y;
  }

  let meshCount = 0;
  let triCount = 0;

  wrapper.traverse((child) => {
    if (!child.isMesh) return;
    meshCount++;
    child.castShadow = true;
    child.receiveShadow = true;

    if (child.geometry) {
      if (!child.geometry.attributes.normal) {
        child.geometry.computeVertexNormals();
      }
      const g = child.geometry;
      triCount += g.index
        ? Math.round(g.index.count / 3)
        : (g.attributes.position ? Math.round(g.attributes.position.count / 3) : 0);
    }

    // Ensure OBJ/untextured meshes have a crisp studio PBR material
    if (!child.material) {
      child.material = new THREE.MeshPhysicalMaterial({
        color: '#a8b0bc',
        metalness: 0.08,
        roughness: 0.68
      });
    } else if (Array.isArray(child.material)) {
      child.material = child.material.map((m) => upgradeMaterial(m));
    } else {
      child.material = upgradeMaterial(child.material);
    }

    // Snapshot original material reference(s) for shading-mode switches & reset
    child.userData._origMat = cloneMaterialSpec(child.material);
  });

  return { wrapper, meshCount, triCount };
}

function upgradeMaterial(mat) {
  if (!mat) {
    return new THREE.MeshPhysicalMaterial({ color: '#a8b0bc', metalness: 0.08, roughness: 0.68 });
  }
  // Convert plain Phong/Lambert from OBJ into physically-based materials while keeping maps/colors
  if (mat.isMeshPhongMaterial || mat.isMeshLambertMaterial) {
    const pbr = new THREE.MeshPhysicalMaterial({
      name: mat.name,
      color: mat.color ? mat.color.clone() : new THREE.Color('#a8b0bc'),
      map: mat.map || null,
      normalMap: mat.normalMap || null,
      bumpMap: mat.bumpMap || null,
      bumpScale: mat.bumpScale || 0.02,
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color('#000000'),
      emissiveIntensity: mat.emissiveIntensity ?? 1,
      opacity: mat.opacity ?? 1,
      transparent: !!mat.transparent || (mat.opacity !== undefined && mat.opacity < 0.99),
      side: mat.side,
      roughness: 0.68,
      metalness: 0.08
    });
    return pbr;
  }
  return mat;
}

function cloneMaterialSpec(mat) {
  if (Array.isArray(mat)) return mat.map((m) => m.clone());
  return mat ? mat.clone() : null;
}

/**
 * Clones a registered imported model independently (supports skinned meshes & separate materials)
 */
export function instantiateImportedAsset(importId, nameOverride) {
  const entry = assetRegistry.get(importId);
  if (!entry) return null;

  const clone = SkeletonUtils.clone(entry.template);
  clone.traverse((child) => {
    if (child.isMesh && child.material) {
      child.material = cloneMaterialSpec(child.material);
      child.userData._origMat = cloneMaterialSpec(child.material);
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  clone.name = nameOverride || entry.baseName;
  return {
    object: clone,
    entry
  };
}

/**
 * Restores a node's meshes back to their original imported textures/materials
 */
export function restoreImportedMaterials(root) {
  root.traverse((child) => {
    if (child.isMesh && child.userData._origMat) {
      child.material = cloneMaterialSpec(child.userData._origMat);
    }
  });
}

/**
 * Applies a material property override across all meshes of an imported model
 */
export function updateImportedMaterialProps(root, opts = {}) {
  root.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (opts.color !== undefined && m.color) m.color.set(opts.color);
      if (opts.emissive !== undefined && m.emissive) m.emissive.set(opts.emissive);
      if (opts.emissiveIntensity !== undefined && 'emissiveIntensity' in m) {
        m.emissiveIntensity = Number(opts.emissiveIntensity);
      }
      if (opts.metalness !== undefined && 'metalness' in m) {
        m.metalness = Number(opts.metalness);
      }
      if (opts.roughness !== undefined && 'roughness' in m) {
        m.roughness = Number(opts.roughness);
      }
      if (opts.clearcoat !== undefined && 'clearcoat' in m) {
        m.clearcoat = Number(opts.clearcoat);
      }
      if (opts.wireframe !== undefined) {
        m.wireframe = !!opts.wireframe;
      }
      m.needsUpdate = true;
    }
  });
}

/**
 * Builds a LoadingManager that resolves relative companion resources (.bin, textures) from dropped/selected FileList
 */
function createCompanionManager(fileMap) {
  const objectUrls = [];
  const manager = new THREE.LoadingManager();

  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const cleanName = decodeURIComponent(url.split('/').pop() || '').toLowerCase();
    const matched = fileMap.get(cleanName);
    if (matched) {
      const blobUrl = URL.createObjectURL(matched);
      objectUrls.push(blobUrl);
      return blobUrl;
    }
    return url;
  });

  return {
    manager,
    cleanup: () => {
      for (const u of objectUrls) URL.revokeObjectURL(u);
    }
  };
}

/**
 * Imports one or more user-selected / dropped files (.glb, .gltf, .obj + optional .mtl/.bin/textures)
 * Returns an array of registered asset entries ready to instantiate into the scene.
 */
export async function importModelFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return [];

  const fileMap = new Map();
  for (const f of files) {
    fileMap.set(f.name.toLowerCase(), f);
  }

  const primaryModels = files.filter((f) => {
    const ext = getExtension(f.name);
    return ext === 'glb' || ext === 'gltf' || ext === 'obj';
  });

  if (!primaryModels.length) {
    throw new Error('Select a .glb, .gltf, or .obj file.');
  }

  const results = [];

  for (const file of primaryModels) {
    const ext = getExtension(file.name);
    const { manager, cleanup } = createCompanionManager(fileMap);

    try {
      let rawRoot = null;
      let animations = [];

      if (ext === 'glb' || ext === 'gltf') {
        const loader = new GLTFLoader(manager);
        const buffer = await file.arrayBuffer();
        const gltf = await new Promise((resolve, reject) => {
          loader.parse(buffer, '', resolve, reject);
        });
        rawRoot = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        animations = gltf.animations || [];
        if (!rawRoot) throw new Error(`No 3D scene found inside ${file.name}`);
      } else if (ext === 'obj') {
        const objLoader = new OBJLoader(manager);

        // Automatically attach matching .mtl if user selected or dropped one alongside the .obj
        const stem = baseName(file.name).toLowerCase();
        const mtlFile =
          fileMap.get(`${stem}.mtl`) ||
          files.find((f) => getExtension(f.name) === 'mtl');

        if (mtlFile) {
          const mtlLoader = new MTLLoader(manager);
          const mtlText = await mtlFile.text();
          const materials = mtlLoader.parse(mtlText, '');
          materials.preload();
          objLoader.setMaterials(materials);
        }

        const objText = await file.text();
        rawRoot = objLoader.parse(objText);
      }

      const { wrapper, meshCount, triCount } = normalizeModelRoot(rawRoot);
      const importId = `imp_${importSeq++}`;
      const entry = {
        importId,
        sourceFile: file.name,
        format: ext.toUpperCase(),
        baseName: baseName(file.name),
        template: wrapper,
        animations,
        meshCount,
        triCount
      };
      assetRegistry.set(importId, entry);
      results.push(entry);
    } finally {
      // Allow texture decoding to finish before revoking companion blob URLs
      setTimeout(cleanup, 4000);
    }
  }

  return results;
}
