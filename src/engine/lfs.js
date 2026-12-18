import * as THREE from 'three';

/**
 * LFS (Learn Fast Script) — Beginner-Friendly 3D Game Scripting Language
 * Designed to be learned in 2-3 days with plain-English blocks, zero semicolons,
 * string interpolation, human-friendly error messages, native 3D commands, Rigid-Body Physics,
 * Volumetric Fog/Rays, Particle FX, Audio, and 2D HUD hooks.
 */

export const LFS_TEMPLATES = [
  {
    id: 'spinFloat',
    label: 'Spin & Float',
    code: `# Smoothly hover and spin in Play Mode
spin 1.4
float 0.35, 2.4`
  },
  {
    id: 'explosionBarrel',
    label: 'Explosion Barrel',
    code: `# Touch to trigger a 3D physics blast that launches nearby crates & balls!
on update
    pulse = 0.6 + sin(time * 5.0) * 0.4
    glow pulse, "#ef4444"
end

on touch
    explode 14, 20
    play_sound "explosion"
    burst "#f97316", 26
    add_score 50
    say "BOOM! Physics blast triggered!"
    hide
end`
  },
  {
    id: 'zeroGravityPad',
    label: 'Zero-G Switch',
    code: `# Toggles between Zero-Gravity and normal Earth gravity on touch!
on start
    zero_g = false
end

on update
    spin 1.2
    if zero_g
        glow 2.0, "#a855f7"
    else
        glow 1.2, "#38bdf8"
    end
end

on touch
    zero_g = not zero_g
    if zero_g
        set_gravity 0
        explode 18, 5
        play_sound "chime"
        say "Zero Gravity ON!"
    else
        set_gravity -12.5
        play_sound "click"
        say "Normal Gravity Restored!"
    end
end`
  },
  {
    id: 'nearGlow',
    label: 'Proximity Glow',
    code: `# Glows cyan & chimes when the player walks nearby
on start
    lit = false
end

on update
    if player_dist below 4.5
        glow 2.2, "#38bdf8"
        if not lit
            lit = true
            play_sound "chime"
            say "{name} activated!"
            burst "#38bdf8", 12
        end
    else
        glow 0.0
        lit = false
    end
end`
  },
  {
    id: 'fxController',
    label: 'VFX Fire & Portal',
    code: `# Switches a Particle Emitter between Fire & Magic Portal on touch
on start
    portal_mode = false
end

on update
    if player_dist below 5
        fx_rate 140
    else
        fx_rate 55
    end
end

on touch
    portal_mode = not portal_mode
    if portal_mode
        fx_preset "portal"
        play_sound "chime"
        say "Portal vortex active!"
    else
        fx_preset "fire"
        play_sound "click"
        say "Back to warm fire!"
    end
end`
  },
  {
    id: 'sunRaysTrigger',
    label: 'Dramatic Sunrays',
    code: `# Boosts volumetric fog & golden sunrays when player enters area
on update
    if player_dist below 6
        volumetric_on
        fog_density 0.032
        sun_rays 1.6
    else
        fog_density 0.016
        sun_rays 0.85
    end
end`
  },
  {
    id: 'patrol',
    label: 'Patrol Motion',
    code: `# Patrol smoothly left and right
on start
    start_x = x
end

on update
    x = start_x + sin(time * 1.6) * 3.0
end`
  },
  {
    id: 'bounceTrap',
    label: 'Bounce Pad',
    code: `# Launches the player with sound & score on touch
on update
    spin 0.8
end

on touch
    jump_player 18
    play_sound "bounce"
    add_score 25
    burst "#fbbf24", 18
    say "Boing! Score is now {score}"
end`
  }
];

export const LFS_CHEATSHEET = [
  ['push 0, 14, -6', 'Apply physics impulse (X, Y, Z) to dynamic body'],
  ['spin_impulse 4, 8, 0', 'Apply torque spin kick to dynamic body'],
  ['set_velocity 0, 10, 0', 'Set exact physics velocity (X, Y, Z)'],
  ['explode 14, 20', 'Radial physics explosion (radius, force)'],
  ['set_gravity -1.62', 'Set world gravity (0 = Zero-G, -1.62 = Moon)'],
  ['spin 1.5', 'Rotate smoothly (or: spin x 1.5)'],
  ['float 0.4, 2', 'Hover up & down (height, speed)'],
  ['move 2, 0, 0', 'Move X, Y, Z units per second'],
  ['goto 0, 3, 0', 'Teleport to exact X, Y, Z'],
  ['orbit 5, 1.2', 'Orbit origin (radius, speed)'],
  ['color "#38bdf8"', 'Change material color'],
  ['glow 2.0, "#38bdf8"', 'Set emissive glow power & color'],
  ['burst "#fbbf24", 14', 'Spawn one-shot particle burst'],
  ['volumetric_on / volumetric_off', 'Toggle volumetric fog & light rays'],
  ['fog_density 0.03', 'Set volumetric fog density (0–0.08)'],
  ['sun_rays 1.4 / light_rays 1.2', 'Tune sunrays & spot/point light shafts'],
  ['fx_on / fx_off', 'Toggle emitter (or: fx_on "CampfireFX")'],
  ['fx_preset "portal"', 'Switch preset: fire, smoke, sparks, rain, snow, portal'],
  ['fx_rate 140', 'Change particle rate (or: fx_rate "CampfireFX", 140)'],
  ['play_sound "coin"', 'Play synth SFX or imported audio'],
  ['stop_sound', 'Stop playing/looping custom sounds'],
  ['jump_player 18', 'Launch player upward'],
  ['add_score 10', 'Add points to the 2D HUD score'],
  ['heal 20 / damage 15', 'Change player HP on the HUD bar'],
  ['set_ui "ScoreLabel", "Hi!"', 'Update any 2D HUD widget by name'],
  ['hide / show', 'Toggle visibility'],
  ['say "Hi {name}"', 'Print message to Output console'],
  ['on start / on update / on touch', 'Lifecycle & touch events']
];

const BUILTIN_PROPS = new Set([
  'x', 'y', 'z',
  'rot_x', 'rot_y', 'rot_z',
  'scale_x', 'scale_y', 'scale_z',
  'time', 'dt', 'name',
  'player_dist', 'player_x', 'player_y', 'player_z',
  'score', 'health'
]);

const RESERVED_WORDS = new Set([
  'if', 'else', 'end', 'repeat', 'times', 'while', 'each', 'in',
  'to', 'return', 'on', 'true', 'false', 'and', 'or', 'not',
  'is', 'above', 'below', 'at', 'least', 'most', 'say', 'spin',
  'move', 'goto', 'float', 'scale', 'color', 'glow', 'orbit',
  'burst', 'jump_player', 'play_sound', 'stop_sound',
  'push', 'spin_impulse', 'set_velocity', 'explode', 'set_gravity',
  'fx_on', 'fx_off', 'fx_preset', 'fx_rate', 'fx_color',
  'volumetric_on', 'volumetric_off', 'fog_density', 'sun_rays', 'light_rays',
  'set_ui', 'add_score', 'set_health', 'heal', 'damage',
  'hide', 'show', 'break', 'continue'
]);

function stripComment(line) {
  let inStr = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
    } else if (ch === '"' || ch === "'") {
      inStr = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function transformExpression(expr, localVars = new Set()) {
  let out = '';
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let raw = '';
      while (j < expr.length) {
        if (expr[j] === '\\' && j + 1 < expr.length) {
          raw += expr[j] + expr[j + 1];
          j += 2;
          continue;
        }
        if (expr[j] === quote) break;
        raw += expr[j];
        j++;
      }
      if (j >= expr.length) {
        throw new Error(`Unclosed text quote (${quote}). Add a matching ${quote} at the end.`);
      }
      if (quote === '"' && raw.includes('{')) {
        const escaped = raw.replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
        const interpolated = escaped.replace(/\{([^{}]+)\}/g, (_, inner) => {
          return '${' + transformCodeChunk(inner.trim(), localVars) + '}';
        });
        out += '`' + interpolated + '`';
      } else {
        out += quote + raw + quote;
      }
      i = j + 1;
    } else {
      let j = i;
      while (j < expr.length && expr[j] !== '"' && expr[j] !== "'") j++;
      out += transformCodeChunk(expr.slice(i, j), localVars);
      i = j;
    }
  }
  return out;
}

function transformCodeChunk(chunk, localVars) {
  let s = chunk;
  s = s.replace(/\bis\s+not\b/g, '!==');
  s = s.replace(/\bat\s+least\b/g, '>=');
  s = s.replace(/\bat\s+most\b/g, '<=');
  s = s.replace(/\bis\b/g, '===');
  s = s.replace(/\babove\b/g, '>');
  s = s.replace(/\bbelow\b/g, '<');
  s = s.replace(/\band\b/g, '&&');
  s = s.replace(/\bor\b/g, '||');
  s = s.replace(/\bnot\b/g, '!');

  s = s.replace(/(^|[^.\w$])([a-zA-Z_]\w*)(?!\s*:)/g, (match, prefix, ident) => {
    if (BUILTIN_PROPS.has(ident) && !localVars.has(ident)) {
      return `${prefix}__lfs.${ident}`;
    }
    return match;
  });

  return s;
}

function parseCommandArgs(rawArgs, localVars) {
  let trimmed = rawArgs.trim();
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return '';
  return transformExpression(trimmed, localVars);
}

export function transpileLFS(source) {
  const lines = String(source || '').split(/\r?\n/);
  const blockStack = [];
  const declaredVars = new Set();
  const topLevelLines = [];
  const hookBodies = { start: [], update: [], touch: [] };
  const fnLines = [];

  let currentTarget = topLevelLines;
  let currentHook = null;
  let loopId = 0;

  const currentLocalScope = () => {
    const locals = new Set();
    for (const blk of blockStack) {
      if (blk.locals) {
        for (const v of blk.locals) locals.add(v);
      }
    }
    return locals;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const raw = stripComment(lines[idx]).trim();
    if (!raw) continue;

    const fail = (msg) => {
      throw new Error(`Line ${lineNum}: ${msg}`);
    };

    try {
      if (raw === 'end') {
        if (!blockStack.length) {
          fail('Extra "end" with no matching if, repeat, while, each, to, or on block.');
        }
        const closed = blockStack.pop();
        currentTarget.push('}');
        if (closed.type === 'on') {
          currentHook = null;
          currentTarget = topLevelLines;
        } else if (closed.type === 'to' && blockStack.length === 0) {
          currentTarget = currentHook ? hookBodies[currentHook] : topLevelLines;
        }
        continue;
      }

      const onMatch = raw.match(/^on\s+(start|update|touch)$/);
      if (onMatch) {
        if (blockStack.length > 0) {
          fail(`"on ${onMatch[1]}" must be at the top level (close earlier blocks with "end" first).`);
        }
        currentHook = onMatch[1];
        currentTarget = hookBodies[currentHook];
        currentTarget.push('{');
        blockStack.push({ type: 'on', keyword: `on ${currentHook}`, line: lineNum });
        continue;
      }
      if (raw.startsWith('on ')) {
        fail(`Unknown event "${raw}". Use "on start", "on update", or "on touch".`);
      }

      const fnMatch = raw.match(/^to\s+([a-zA-Z_]\w*)(?:\s*\(([^)]*)\))?$/);
      if (fnMatch) {
        const fnName = fnMatch[1];
        const params = (fnMatch[2] || '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const target = blockStack.length === 0 ? fnLines : currentTarget;
        currentTarget = target;
        currentTarget.push(`function ${fnName}(${params.join(', ')}) {`);
        blockStack.push({ type: 'to', keyword: `to ${fnName}`, line: lineNum, locals: new Set(params) });
        continue;
      }

      const locals = currentLocalScope();

      if (/^if\s+/.test(raw)) {
        const cond = transformExpression(raw.slice(3).trim(), locals);
        if (!cond) fail('Write a condition after "if", like: if player_dist below 4');
        currentTarget.push(`if (${cond}) {`);
        blockStack.push({ type: 'if', keyword: 'if', line: lineNum });
        continue;
      }

      if (/^else\s+if\s+/.test(raw)) {
        const top = blockStack[blockStack.length - 1];
        if (!top || top.type !== 'if') {
          fail('"else if" can only be used inside an "if" block.');
        }
        const cond = transformExpression(raw.replace(/^else\s+if\s+/, '').trim(), locals);
        currentTarget.push(`} else if (${cond}) {`);
        continue;
      }

      if (raw === 'else') {
        const top = blockStack[blockStack.length - 1];
        if (!top || top.type !== 'if') {
          fail('"else" can only be used inside an "if" block.');
        }
        currentTarget.push('} else {');
        continue;
      }

      const repMatch = raw.match(/^repeat\s+(.+?)(?:\s+times)?$/);
      if (repMatch && raw.startsWith('repeat ')) {
        const countExpr = transformExpression(repMatch[1].trim(), locals);
        const id = loopId++;
        currentTarget.push(`for (let __rep${id} = 0, __lim${id} = Math.min(5000, Math.floor(${countExpr})); __rep${id} < __lim${id}; __rep${id}++) {`);
        blockStack.push({ type: 'repeat', keyword: 'repeat', line: lineNum });
        continue;
      }

      if (/^while\s+/.test(raw)) {
        const cond = transformExpression(raw.slice(6).trim(), locals);
        const id = loopId++;
        currentTarget.push(`let __wg${id} = 0; while (${cond}) { if (++__wg${id} > 5000) throw new Error("While loop exceeded 5000 steps.");`);
        blockStack.push({ type: 'while', keyword: 'while', line: lineNum });
        continue;
      }

      const eachMatch = raw.match(/^each\s+([a-zA-Z_]\w*)\s+in\s+(.+)$/);
      if (eachMatch) {
        const varName = eachMatch[1];
        const listExpr = transformExpression(eachMatch[2].trim(), locals);
        currentTarget.push(`for (const ${varName} of (${listExpr} || [])) {`);
        blockStack.push({ type: 'each', keyword: 'each', line: lineNum, locals: new Set([varName]) });
        continue;
      }

      if (raw === 'return') { currentTarget.push('return;'); continue; }
      if (/^return\s+/.test(raw)) {
        currentTarget.push(`return ${transformExpression(raw.slice(7).trim(), locals)};`);
        continue;
      }
      if (raw === 'break' || raw === 'continue') {
        currentTarget.push(`${raw};`);
        continue;
      }

      if (raw === 'hide') { currentTarget.push('__lfs.hide();'); continue; }
      if (raw === 'show') { currentTarget.push('__lfs.show();'); continue; }
      if (raw === 'stop_sound') { currentTarget.push('__lfs.stopSound();'); continue; }
      if (raw === 'fx_on') { currentTarget.push('__lfs.fxOn();'); continue; }
      if (raw === 'fx_off') { currentTarget.push('__lfs.fxOff();'); continue; }
      if (raw === 'volumetric_on') { currentTarget.push('__lfs.volumetricOn();'); continue; }
      if (raw === 'volumetric_off') { currentTarget.push('__lfs.volumetricOff();'); continue; }

      const spinAxisMatch = raw.match(/^spin\s+([xyz])\s+(.+)$/i);
      if (spinAxisMatch) {
        const axis = spinAxisMatch[1].toLowerCase();
        const spd = transformExpression(spinAxisMatch[2].trim(), locals);
        currentTarget.push(`__lfs.spin("${axis}", ${spd});`);
        continue;
      }

      const cmdMatch = raw.match(/^(say|spin|move|goto|float|scale|color|glow|orbit|burst|jump_player|play_sound|stop_sound|push|spin_impulse|set_velocity|explode|set_gravity|fx_on|fx_off|fx_preset|fx_rate|fx_color|fog_density|sun_rays|light_rays|set_ui|add_score|set_health|heal|damage)(?:\s+(.*)|\((.*)\))$/);
      if (cmdMatch) {
        const cmd = cmdMatch[1];
        const argsRaw = cmdMatch[2] !== undefined ? cmdMatch[2] : (cmdMatch[3] || '');
        const fnMap = {
          jump_player: 'jumpPlayer',
          play_sound: 'playSound',
          stop_sound: 'stopSound',
          spin_impulse: 'spinImpulse',
          set_velocity: 'setVelocity',
          set_gravity: 'setGravity',
          fx_on: 'fxOn',
          fx_off: 'fxOff',
          fx_preset: 'fxPreset',
          fx_rate: 'fxRate',
          fx_color: 'fxColor',
          fog_density: 'fogDensity',
          sun_rays: 'sunRays',
          light_rays: 'lightRays',
          set_ui: 'setUi',
          add_score: 'addScore',
          set_health: 'setHealth'
        };
        const jsFn = fnMap[cmd] || cmd;
        const parsedArgs = parseCommandArgs(argsRaw, locals);
        currentTarget.push(`__lfs.${jsFn}(${parsedArgs});`);
        continue;
      }

      const assignMatch = raw.match(/^([a-zA-Z_]\w*)\s*=(?!=)\s*(.+)$/);
      if (assignMatch) {
        const varName = assignMatch[1];
        if (RESERVED_WORDS.has(varName)) {
          fail(`"${varName}" is a reserved LFS keyword and cannot be used as a variable name.`);
        }
        const rhs = transformExpression(assignMatch[2].trim(), locals);
        if (BUILTIN_PROPS.has(varName) && !locals.has(varName)) {
          currentTarget.push(`__lfs.${varName} = ${rhs};`);
        } else {
          if (!locals.has(varName)) declaredVars.add(varName);
          currentTarget.push(`${varName} = ${rhs};`);
        }
        continue;
      }

      currentTarget.push(`${transformExpression(raw, locals)};`);
    } catch (err) {
      if (err.message.startsWith('Line ')) throw err;
      fail(err.message);
    }
  }

  if (blockStack.length > 0) {
    const unclosed = blockStack[blockStack.length - 1];
    throw new Error(`Line ${unclosed.line}: You opened "${unclosed.keyword}" here — add "end" to close it.`);
  }

  const varDecls = declaredVars.size
    ? `let ${Array.from(declaredVars).map((v) => `${v} = undefined`).join(', ')};`
    : '';

  const hasHooks = hookBodies.start.length || hookBodies.update.length || hookBodies.touch.length;
  const updateBody = hasHooks ? hookBodies.update.join('\n') : topLevelLines.join('\n');
  const startBody = hasHooks ? [topLevelLines.join('\n'), hookBodies.start.join('\n')].join('\n') : '';
  const touchBody = hookBodies.touch.join('\n');

  return `
const { sin, cos, abs, round, min, max, floor, ceil, sqrt, PI } = Math;
const random = (a = 0, b = 1) => a + Math.random() * (b - a);
${varDecls}
${fnLines.join('\n')}
return {
  onStart() {
${startBody}
  },
  onUpdate() {
${updateBody}
  },
  onTouch() {
${touchBody}
  }
};
`;
}

export function compileLFSScript(source) {
  const jsCode = transpileLFS(source);
  const factory = new Function('__lfs', jsCode);

  return function createInstance(obj, runtimeApi) {
    const basePos = obj ? obj.position.clone() : new THREE.Vector3();
    const state = { dt: 0.016, time: 0, lastSayTime: -999, lastSayMsg: '' };

    const setMaterials = (fn) => {
      if (!obj) return;
      if (obj.isMesh && obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach(fn);
      } else {
        obj.traverse((c) => {
          if (!c.isMesh || !c.material) return;
          const list = Array.isArray(c.material) ? c.material : [c.material];
          list.forEach(fn);
        });
      }
    };

    const lfsBridge = {
      get x() { return obj ? obj.position.x : 0; },
      set x(v) { if (obj) obj.position.x = Number(v) || 0; },
      get y() { return obj ? obj.position.y : 0; },
      set y(v) { if (obj) obj.position.y = Number(v) || 0; },
      get z() { return obj ? obj.position.z : 0; },
      set z(v) { if (obj) obj.position.z = Number(v) || 0; },

      get rot_x() { return obj ? obj.rotation.x : 0; },
      set rot_x(v) { if (obj) obj.rotation.x = Number(v) || 0; },
      get rot_y() { return obj ? obj.rotation.y : 0; },
      set rot_y(v) { if (obj) obj.rotation.y = Number(v) || 0; },
      get rot_z() { return obj ? obj.rotation.z : 0; },
      set rot_z(v) { if (obj) obj.rotation.z = Number(v) || 0; },

      get scale_x() { return obj ? obj.scale.x : 1; },
      set scale_x(v) { if (obj) obj.scale.x = Math.max(0.05, Number(v) || 1); },
      get scale_y() { return obj ? obj.scale.y : 1; },
      set scale_y(v) { if (obj) obj.scale.y = Math.max(0.05, Number(v) || 1); },
      get scale_z() { return obj ? obj.scale.z : 1; },
      set scale_z(v) { if (obj) obj.scale.z = Math.max(0.05, Number(v) || 1); },

      get time() { return state.time; },
      get dt() { return state.dt; },
      get name() { return obj ? obj.name : 'HUD'; },

      get player_x() { return runtimeApi.playerPos.x; },
      get player_y() { return runtimeApi.playerPos.y; },
      get player_z() { return runtimeApi.playerPos.z; },
      get player_dist() { return obj ? obj.position.distanceTo(runtimeApi.playerPos) : 0; },

      get score() { return runtimeApi.getScore ? runtimeApi.getScore() : 0; },
      set score(v) { if (runtimeApi.setScore) runtimeApi.setScore(Number(v) || 0); },
      get health() { return runtimeApi.getHealth ? runtimeApi.getHealth() : 100; },
      set health(v) { if (runtimeApi.setHealth) runtimeApi.setHealth(Number(v) || 0); },

      say(msg) {
        const text = String(msg ?? '');
        if (text === state.lastSayMsg && state.time - state.lastSayTime < 0.8) return;
        state.lastSayMsg = text;
        state.lastSayTime = state.time;
        runtimeApi.log(`[LFS · ${obj ? obj.name : 'HUD'}] ${text}`);
      },

      spin(a = 1.2, b) {
        if (!obj) return;
        if (typeof a === 'string') {
          const spd = Number(b ?? 1.2);
          if (a === 'x') obj.rotation.x += spd * state.dt;
          else if (a === 'z') obj.rotation.z += spd * state.dt;
          else obj.rotation.y += spd * state.dt;
        } else {
          obj.rotation.y += (Number(a) || 0) * state.dt;
        }
      },

      move(dx = 0, dy = 0, dz = 0) {
        if (!obj) return;
        obj.position.x += (Number(dx) || 0) * state.dt;
        obj.position.y += (Number(dy) || 0) * state.dt;
        obj.position.z += (Number(dz) || 0) * state.dt;
      },

      goto(nx = 0, ny = 0, nz = 0) {
        if (obj) obj.position.set(Number(nx) || 0, Number(ny) || 0, Number(nz) || 0);
      },

      float(height = 0.35, speed = 2.4) {
        if (!obj) return;
        obj.position.y = basePos.y + Math.sin(state.time * (Number(speed) || 2.4)) * (Number(height) || 0.35);
      },

      scale(sx = 1, sy, sz) {
        if (!obj) return;
        const vx = Math.max(0.05, Number(sx) || 1);
        const vy = sy === undefined ? vx : Math.max(0.05, Number(sy) || 1);
        const vz = sz === undefined ? vx : Math.max(0.05, Number(sz) || 1);
        obj.scale.set(vx, vy, vz);
      },

      color(hexOrName = '#ffffff') {
        if (!obj) return;
        const c = new THREE.Color(hexOrName);
        if (obj.isLight && obj.color) { obj.color.copy(c); return; }
        setMaterials((m) => { if (m.color) m.color.copy(c); });
      },

      glow(power = 1.5, hexOrName) {
        if (!obj) return;
        const p = Math.max(0, Number(power) || 0);
        const c = hexOrName ? new THREE.Color(hexOrName) : null;
        setMaterials((m) => {
          if ('emissiveIntensity' in m) m.emissiveIntensity = p;
          if (c && m.emissive) m.emissive.copy(c);
        });
      },

      orbit(radius = 5, speed = 1.0) {
        if (!obj) return;
        const r = Number(radius) || 5;
        const s = Number(speed) || 1;
        obj.position.x = Math.cos(state.time * s) * r;
        obj.position.z = Math.sin(state.time * s) * r;
      },

      burst(hexOrName = '#38bdf8', count = 14) {
        const col = new THREE.Color(hexOrName).getHex();
        const origin = obj ? obj.position.clone().add(new THREE.Vector3(0, 0.6, 0)) : runtimeApi.playerPos.clone();
        runtimeApi.spawnBurst(origin, col, Math.min(40, Math.max(1, Number(count) || 14)));
      },

      jumpPlayer(force = 17.5) {
        runtimeApi.launchPlayer(Number(force) || 17.5);
      },

      playSound(name = 'chime', volume = 0.85, loop = false) {
        if (runtimeApi.playSound) runtimeApi.playSound(name, volume, loop);
      },

      stopSound(name) {
        if (runtimeApi.stopSound) runtimeApi.stopSound(name);
      },

      push(ix = 0, iy = 8, iz = 0) {
        if (runtimeApi.physicsControl) runtimeApi.physicsControl(obj, 'push', [ix, iy, iz]);
      },

      spinImpulse(rx = 0, ry = 6, rz = 0) {
        if (runtimeApi.physicsControl) runtimeApi.physicsControl(obj, 'spin', [rx, ry, rz]);
      },

      setVelocity(vx = 0, vy = 0, vz = 0) {
        if (runtimeApi.physicsControl) runtimeApi.physicsControl(obj, 'velocity', [vx, vy, vz]);
      },

      explode(radius = 12, force = 18) {
        if (runtimeApi.physicsControl) runtimeApi.physicsControl(obj, 'explode', [radius, force]);
      },

      setGravity(g = -12.5) {
        if (runtimeApi.physicsControl) runtimeApi.physicsControl(obj, 'gravity', Number(g));
      },

      fxOn(targetName) {
        if (runtimeApi.fxControl) runtimeApi.fxControl(obj, targetName, 'on');
      },

      fxOff(targetName) {
        if (runtimeApi.fxControl) runtimeApi.fxControl(obj, targetName, 'off');
      },

      fxPreset(a, b) {
        if (!runtimeApi.fxControl) return;
        if (b !== undefined) runtimeApi.fxControl(obj, a, 'preset', b);
        else runtimeApi.fxControl(obj, null, 'preset', a);
      },

      fxRate(a, b) {
        if (!runtimeApi.fxControl) return;
        if (b !== undefined) runtimeApi.fxControl(obj, a, 'rate', Number(b));
        else runtimeApi.fxControl(obj, null, 'rate', Number(a));
      },

      fxColor(a, b, c) {
        if (!runtimeApi.fxControl) return;
        if (c !== undefined) runtimeApi.fxControl(obj, a, 'color', { start: b, end: c });
        else if (b !== undefined && typeof a === 'string' && !a.startsWith('#')) {
          runtimeApi.fxControl(obj, a, 'color', { start: b });
        } else {
          runtimeApi.fxControl(obj, null, 'color', { start: a, end: b });
        }
      },

      volumetricOn() {
        if (runtimeApi.volumetricControl) runtimeApi.volumetricControl('enabled', true);
      },

      volumetricOff() {
        if (runtimeApi.volumetricControl) runtimeApi.volumetricControl('enabled', false);
      },

      fogDensity(val = 0.02) {
        if (runtimeApi.volumetricControl) runtimeApi.volumetricControl('fogDensity', Number(val));
      },

      sunRays(val = 1.0) {
        if (runtimeApi.volumetricControl) runtimeApi.volumetricControl('sunRays', Number(val));
      },

      lightRays(val = 1.0) {
        if (runtimeApi.volumetricControl) runtimeApi.volumetricControl('lightRays', Number(val));
      },

      setUi(widgetName, value) {
        if (runtimeApi.setUi) runtimeApi.setUi(widgetName, value);
      },

      addScore(pts = 10) {
        if (runtimeApi.addScore) runtimeApi.addScore(Number(pts) || 0);
      },

      setHealth(hp = 100) {
        if (runtimeApi.setHealth) runtimeApi.setHealth(Number(hp) || 0);
      },

      heal(amount = 20) {
        if (runtimeApi.heal) runtimeApi.heal(Number(amount) || 0);
      },

      damage(amount = 15) {
        if (runtimeApi.damage) runtimeApi.damage(Number(amount) || 0);
      },

      hide() { if (obj) obj.visible = false; },
      show() { if (obj) obj.visible = true; }
    };

    const hooks = factory(lfsBridge);

    return {
      start() {
        state.dt = 0;
        state.time = 0;
        if (hooks.onStart) hooks.onStart();
      },
      update(dt, time) {
        state.dt = dt;
        state.time = time;
        if (hooks.onUpdate) hooks.onUpdate();
      },
      touch(dt, time) {
        state.dt = dt;
        state.time = time;
        if (hooks.onTouch) hooks.onTouch();
      }
    };
  };
}
