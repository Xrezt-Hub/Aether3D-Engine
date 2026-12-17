# LFS 3-Day Beginner Tutorial — Build *Sky Crystal Rush* in Aether3D Engine

This 3-day hands-on guide takes you from writing your first line of **LFS (Learn Fast Script)** to shipping a playable 3D mini-game inside **Aether3D Engine**—no prior coding experience needed.

- **Total time:** ~6–7 hours across 3 days
- **What you'll build:** **Sky Crystal Rush** — a playable 3D arena with glowing collectible crystals, a super bounce pad, a patrolling hazard drone, a cooldown healing shrine, a locked victory gate, and a live 2D HUD.

## Before You Start: 4 Golden Rules of LFS

- **No semicolons or curly braces:** Write one instruction per line.
- **Every block closes with `end`:** Whenever you start `on`, `if`, `repeat`, `while`, `each`, or `to`, close it with `end`.
- **Plain-English logic:** Use `is`, `is not`, `above`, `below`, `at least`, `at most`, `and`, `or`, and `not`.
- **Notes start with `#`:** LFS skips anything after `#`, so you can leave reminders for yourself.

---

## Day 1 — First Scripts, Variables & Decisions (~90–120 min)

**Goal:** Make a 3D object move, glow, greet the player, and react to touch.

### Step 1: Set Up a Clean Sandbox

1. Open Aether3D Engine → tap **`☰`** (top-right) → **New Empty Studio Floor**.
2. Tap **`Cube`** in **Explorer** (or tap it in the 3D viewport).
3. Tap the **Script** tab in the top bar. Verify the toggle next to the dropdown says **LFS** and the bottom-right editor bar reads **`LFS Ready`** / **`LFS Valid`**.

### Step 2: Write Your First 3 Lines

Clear the editor, paste this, and tap **▶ Save & Play**:

```lfs
# Spin, hover up and down, and glow cyan
spin 1.5
float 0.35, 2.2
glow 1.6, "#38bdf8"
```

- `spin 1.5` rotates the object around its vertical (`Y`) axis at 1.5 radians/sec. *(Try `spin x 1.5` or `spin z 1.5` to tilt or roll instead.)*
- `float 0.35, 2.2` bobs 0.35 units up and down at speed 2.2.
- `glow 1.6, "#38bdf8"` sets the emissive brightness and hex color.

Press **Stop** (`■`) when you're done—Aether3D restores the cube's original position and material automatically.

### Step 3: Variables, Math & Messages

Variables store information under a name you choose using `=`. Drop any variable inside double quotes with `{variable}` to print it:

```lfs
# Store values in variables, then reuse them
spin_rate = 2.0
bob_height = 0.2 + 0.15

spin spin_rate
float bob_height, 2.4
say "{name} spinning at {spin_rate}"
```

Open the **Output** toggle in the bottom status bar during **Play** to read `say` messages. *(LFS automatically throttles identical messages from the same object so your console doesn't flood 60 times a second.)*

### Step 4: Events (`on start`, `on update`, `on touch`)

Without `on` blocks, LFS runs every line every frame. When you want more control, split your code into **3 lifecycle hooks**:

| Hook | When It Runs | Common Use |
|---|---|---|
| `on start` | Once when you tap **Play** | Set starting variables (`hits = 0`, `lit = false`) |
| `on update` | Every frame while playing | Continuous motion, glowing, distance checks |
| `on touch` | When the player touches the object | Pickups, bounce pads, damage, victory checks |

### Day 1 Mini-Project — Proximity Welcome Beacon

Replace the Cube's script with this, tap **Validate & Save**, then **▶ Save & Play**. Walk close to the Cube (WASD on desktop or the left virtual joystick on mobile), then bump right into it:

```lfs
# Proximity Welcome Beacon
on start
    greeted = false
    glow_power = 0.4
end

on update
    spin 1.0
    float 0.25, 2.0

    if player_dist below 5
        glow_power = 2.2
        glow glow_power, "#38bdf8"
        if not greeted
            greeted = true
            burst "#38bdf8", 14
            say "Welcome near {name}! Distance: {round(player_dist)}"
        end
    else
        glow_power = 0.4
        glow glow_power, "#818cf8"
        greeted = false
    end
end

on touch
    jump_player 16
    burst "#fbbf24", 16
    say "You touched {name}!"
end
```

**Day 1 Practice Challenge:** Change the proximity range from `5` to `7`, make the beacon glow green (`"#22c55e"`) when close, and print a custom message when you touch it.

---

## Day 2 — Motion, Loops, Functions & Live HUD (~120 min)

**Goal:** Animate objects smoothly, eliminate repeated code with loops and functions, and connect LFS directly to the **UI** tab.

### Step 1: Smooth Motion & Built-In Properties

Every object already has live variables you can read or change: `x`, `y`, `z`, `rot_x`, `rot_y`, `rot_z`, `scale_x`, `scale_y`, `scale_z`, `time`, `dt`, `name`, `player_dist`, `score`, and `health`.

Try sliding a platform left and right using `sin(time * speed)`:

```lfs
# Smooth side-to-side patrol
on start
    start_x = x
end

on update
    x = start_x + sin(time * 1.6) * 3.0
end
```

*(Tip: Avoid using `float` and `move 0, 1, 0` on the same object—`float` anchors Y to where the object started, overriding vertical `move` changes.)*

You can also orbit around `(0, y, 0)` in a single line: `orbit 5.5, 1.1`.

### Step 2: Loops (`repeat`, `each`, `while`)

Use loops instead of copy-pasting the same line multiple times:

```lfs
# Repeat bursts and loop through a list on touch
on start
    ranks = ["Rookie", "Explorer", "Legend"]
end

on touch
    repeat 3 times
        burst "#fbbf24", 10
    end
    each title in ranks
        say "Unlocked rank: {title}"
    end
end
```

- `repeat 3 times ... end` runs a block a fixed number of times.
- `each title in ranks ... end` steps through every item in a list.
- `while hp above 0 ... end` loops while a condition stays true (capped at 5,000 steps so your game never freezes).

### Step 3: Reusable Functions (`to ... end`)

Functions let you name a group of instructions and call it anywhere. Always define `to` functions at the **top level** (outside `on start`, `on update`, and `on touch`):

```lfs
to give_reward(points, hp_gain)
    add_score points
    heal hp_gain
    burst "#22c55e", 16
    set_ui "ScoreLabel", "Score: {score} | HP: {health}"
    say "Reward! +{points} pts, +{hp_gain} HP"
end
```

### Step 4: Connect LFS to the 2D HUD

Aether3D's default **Action RPG HUD** (open the **UI** tab to see it) includes widgets named `StatusPanel`, `HealthBar`, `ScoreLabel`, and `BoostButton`:

| LFS Command | Effect on the 2D HUD |
|---|---|
| `add_score 25` | Adds 25 to `{score}` across all labels |
| `heal 20` / `damage 15` | Raises or lowers player `health` on `HealthBar` |
| `set_health 100` | Sets player HP directly |
| `set_ui "ScoreLabel", "GO!"` | Replaces text on a label/button or value on a custom bar |

### Day 2 Mini-Project — Moving Heal & Boost Pad

Paste this into a **Cylinder** (scaled flat like a pad) and tap **▶ Save & Play**:

```lfs
# Moving Heal & Boost Pad
on start
    start_x = x
end

to give_reward(points, hp_gain)
    add_score points
    heal hp_gain
    burst "#22c55e", 16
    set_ui "ScoreLabel", "Score: {score} | HP: {health}"
    say "Reward! +{points} pts, +{hp_gain} HP"
end

on update
    x = start_x + sin(time * 1.2) * 2.5
    glow 1.2 + sin(time * 4.0) * 0.6, "#22c55e"
    spin 0.8
end

on touch
    jump_player 18
    give_reward(20, 15)
    repeat 2 times
        burst "#38bdf8", 8
    end
end
```

### Quick Debugging Reference

If you see a red line number in the Script Studio gutter, check this table:

| Beginner Mistake | What LFS Tells You | Fix |
|---|---|---|
| Missing `end` | `Line X: You opened "if" here — add "end" to close it.` | Add `end` at the bottom of that block |
| Unclosed quote | `Unclosed text quote ("). Add a matching " at the end.` | Close the string with `"` |
| Variable named like a keyword | `"scale" is a reserved LFS keyword...` | Pick another name like `size_val` |
| `on` block inside another block | `"on update" must be at the top level...` | Close the earlier block with `end` first |

---

## Day 3 — Build *Sky Crystal Rush* (Playable 3D Mini-Game) (~2.5–3 hours)

**Goal:** Build a complete playable mini-game where the player collects 3 glowing crystals, dodges a patrolling hazard drone, heals at a shrine, and unlocks the victory gate at 150 points.

*(Player spawns at `(0, 1.6, 8.2)` facing toward the center of the arena.)*

### Phase 1: Assemble the Arena (30 min)

1. Start from **☰ → New Empty Studio Floor** (delete the starter `Cube` so you have a clean `Ground`).
2. Use the bottom **`+`** button to add these objects, rename them in **Properties → Transform**, and set their positions, scales, and **Collider Role** (in **Properties → Physics & Game**):

| Object Name | Shape | Pos `(X, Y, Z)` | Scale `(X, Y, Z)` | Collider Role |
|---|---|---|---|---|
| `Crystal_1` | Sphere (or Capsule) | `(-5, 1.2, 1)` | `(0.7, 1.1, 0.7)` | `Non-Solid` |
| `Crystal_2` | Sphere (or Capsule) | `(5, 1.2, -1)` | `(0.7, 1.1, 0.7)` | `Non-Solid` |
| `Crystal_3` | Sphere (or Capsule) | `(0, 4.8, -5)` | `(0.8, 1.2, 0.8)` | `Non-Solid` |
| `BouncePad` | Cylinder | `(0, 0.2, 2.5)` | `(1.6, 0.2, 1.6)` | `Static Solid` |
| `HazardDrone` | Cone (or Torus) | `(0, 1.1, -1)` | `(0.9, 0.9, 0.9)` | `Non-Solid` |
| `HealOrb` | Sphere | `(-6, 1.1, 5.5)` | `(0.65, 0.65, 0.65)` | `Non-Solid` |
| `FinishGate` | Cube | `(0, 2.2, -8.5)` | `(3.2, 3.0, 0.6)` | `Static Solid` |

*(Optional: For extra polish, select **Environment** in **Explorer** and switch **Sky Preset** to `Golden Sunset` or `Midnight Studio`.)*

### Phase 2: Add the 5 LFS Game Scripts (60–90 min)

Open the **Script** tab, pick each object from the top dropdown, paste its script, and tap **Validate & Save**.

#### 1. `Crystal_1` (repeat or Duplicate with `⧉` for `Crystal_2` and `Crystal_3`)

```lfs
# Collectible Energy Crystal (+50 points)
on update
    spin 1.8
    float 0.3, 2.6

    if player_dist below 4.5
        glow 2.5, "#38bdf8"
    else
        glow 1.0, "#60a5fa"
    end
end

on touch
    add_score 50
    burst "#38bdf8", 18
    say "Collected {name}! Score: {score}"
    hide
end
```

#### 2. `BouncePad` (Launches player up to grab `Crystal_3`)

```lfs
# Super Bounce Pad
on update
    pulse = 1.1 + sin(time * 4.0) * 0.6
    glow pulse, "#22d3ee"
end

on touch
    jump_player 20
    burst "#22d3ee", 16
    say "Super Jump!"
end
```

#### 3. `HazardDrone` (Patrols across the arena with damage + knockback)

Using `Non-Solid` lets our LFS script handle the `-25 HP` damage cleanly without triggering the built-in instant-respawn hazard behavior.

```lfs
# Patrolling Hazard Drone
on start
    start_x = x
end

on update
    x = start_x + sin(time * 2.0) * 5.0
    spin 3.2
    glow 1.8 + sin(time * 8.0) * 0.7, "#ef4444"
end

on touch
    damage 25
    jump_player 11
    burst "#ef4444", 18
    say "Ouch! -25 HP (HP left: {health})"
end
```

#### 4. `HealOrb` (Introduces real game-dev cooldowns using `time`)

```lfs
# Healing Shrine with a 4-second cooldown
on start
    ready_at = 0
end

on update
    float 0.25, 2.0
    if time at least ready_at
        glow 1.9, "#22c55e"
        spin 1.2
    else
        glow 0.2, "#475569"
        spin 0.3
    end
end

on touch
    if time at least ready_at
        ready_at = time + 4
        heal 30
        burst "#22c55e", 16
        say "Healed +30 HP! ({health}/100)"
    else
        wait_sec = round(ready_at - time)
        say "Recharging... {wait_sec}s left"
    end
end
```

#### 5. `FinishGate` (Win condition locked until score reaches 150)

```lfs
# Victory Gate — unlocks at 150 points (all 3 crystals)
on start
    won = false
end

to celebrate_win()
    add_score 100
    set_ui "ScoreLabel", "YOU WIN! Score: {score}"
    repeat 4 times
        burst "#fbbf24", 16
    end
    say "Victory! Final Score: {score}"
    hide
end

on update
    if score at least 150 and not won
        glow 2.4, "#fbbf24"
        spin 0.6
    else
        glow 0.5, "#94a3b8"
    end
end

on touch
    if won
        return
    end
    if score at least 150
        won = true
        celebrate_win()
    else
        needed = 150 - score
        say "Locked! Need {needed} more pts."
    end
end
```

### Phase 3: Customize the 2D HUD (20 min)

1. Open the **UI** tab and ensure the **Live** checkbox is checked.
2. Select **`ScoreLabel`** → in **Properties**, set **Text Content** to: `SCORE: {score}  •  HP: {health}` (or keep the default).
3. Select **`HealthBar`** → verify **Data Binding** is **`Player Health (Live)`**.
4. Select **`BoostButton`** → change **On Tap / Click Action** to **`Run Custom LFS Code`** and paste:

```lfs
jump_player 18
add_score 5
burst "#38bdf8", 12
say "HUD Boost activated!"
```

### Phase 4: Playtest & Save (20 min)

1. Tap **▶ Test HUD** (or **Play** `▶` in the top bar).
2. Test every rule:
   - Touch `FinishGate` early → it should report `Locked! Need 150 more pts.` in **Output**.
   - Grab `Crystal_1`, `Crystal_2`, and use `BouncePad` to reach `Crystal_3` (`150` points total).
   - Bump `HazardDrone` → confirm HP drops by 25 on `HealthBar`, then test `HealOrb` twice to verify the 4-second recharge cooldown.
   - Run into the glowing gold `FinishGate` → celebrate the win burst and `YOU WIN!` label!
3. Press **Stop** (`■`), then tap the amber **Save** button (or **☰ → Save Project (.json)**) to save your game, and **Export .lfs** on any favorite script to keep reusable building blocks.

### Next-Level Bonus Challenges

- **Swap in custom 3D art:** Import a `.GLB` crystal or robot model via the **Explorer** upload button and copy your LFS script onto it.
- **Add a speed-run goal:** Use `time` inside `celebrate_win()` to display `"YOU WIN in {round(time)}s!"`.
- **Add a second enemy:** Duplicate `HazardDrone` with **`⧉`**, move it to `z = 2`, and invert its motion using `cos(time * 2.2) * 4.5`.
