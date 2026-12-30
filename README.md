![](https://img.shields.io/badge/Foundry-v14.371-informational)
![](https://img.shields.io/badge/D&D-v6.1.2-informational)
[![Latest release](https://img.shields.io/github/v/release/IainFielding/Simple-Damage-Log?label=Release)](https://github.com/IainFielding/Simple-Damage-Log/releases/latest)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-sogrom?logo=ko-fi&logoColor=white)](https://ko-fi.com/sogrom)<br>

# Simple Damage Log

Every change to a D&D 5e actor's hit points, posted to the chat log, with undo.

![A paladin's party fighting a young red dragon over lava, with every hit and heal listed in the chat log beside the scene](docs/screenshots/hero.webp)

When a creature takes damage or is healed, by a damage card, the token's HP bar, the character sheet
or a macro, a short entry appears in chat. It shows HP before and after, what changed it, and lets
you take it back with a right-click.

[Install](#install) · [What it does](#what-it-does) · [What players see](#what-players-see) ·
[Settings](#settings) · [For module authors](#for-module-authors)

## Install

In Foundry, open **Add-on Modules → Install Module**, paste this into **Manifest URL** and click
**Install**:

```
https://github.com/IainFielding/Simple-Damage-Log/releases/latest/download/module.json
```

Then turn it on in your world under **Manage Modules**.

| You need | |
| --- | --- |
| Foundry VTT | v14 (14.359 or later, verified 14.371) |
| Game system | D&D 5e **6.0.0** or later in the 6.x line |

No libWrapper or other library is needed.

## What it does

### Knows what hit you

<img align="right" width="380" src="docs/screenshots/types.webp" alt="Morthos takes 21 fire damage, resisted, from the dragon's Fire Breath. The dragon takes 11 slashing and 14 radiant from Krusk's Longsword, and is immune to the fire">

Damage applied from a chat card lists its types, flags resistance, vulnerability, immunity and damage
thresholds, and names the attack it came from. No more "wait, did you halve that?"

A change typed into the sheet or the token bar is logged too, without types.

<br clear="right">

### Undo and redo

Applied it to the wrong target? Right-click the entry and choose **Undo Damage** or **Undo Healing**.

![Right-clicking Krusk's entry and choosing Undo Damage: his HP bar fills and the entry is struck through. Redo Damage takes the HP off again](docs/screenshots/undo.webp)

The HP goes back relative to what it is *now*, so anything that happened since is kept. The entry is
struck through; right-click it again to **Redo**. HP stays between 0 and the actor's maximum, unless
you switch that off.

### Logs every kind of HP

<img align="right" width="380" src="docs/screenshots/kinds.webp" alt="Four entries: temporary HP gained, a hit soaked partly by temporary HP, HP and maximum HP lost together, and an undone hit struck through">

HP, temporary HP and temporary changes to maximum HP each get their own row, so you can see how much
of a hit the temp HP soaked up. **Max HP** is the temporary adjustment, so it starts at 0.

- Damage entries have a red edge, healing a green one.
- HP recovered on a rest is logged, hit dice included, unless you switch on **Don't log rests**.
- Entries stay in the chat log. There is no extra tab, and by default they don't flash the chat tab or
  play a sound.

A maximum HP bonus that comes from an active effect isn't logged, because the actor's own HP doesn't change.

<br clear="right">

### Light or dark

It follows Foundry's own light and dark interface themes.

<p align="center"><img width="380" src="docs/screenshots/light.webp" alt="A damage and a healing entry in the light interface theme"></p>

## What players see

The same fight, on the GM's screen and on the screen of the player who owns Krusk:

| The GM | Krusk's player |
| :---: | :---: |
| <img width="400" src="docs/screenshots/gm-view.webp" alt="The GM's log: every entry has its table of old and new HP"> | <img width="400" src="docs/screenshots/player-view.webp" alt="The player's log: full tables for Krusk, one line for Morthos, and the dragon shown as Unknown creature"> |

- **Their own characters in full.** Players see the HP table for actors they have at least the chosen
  permission on (Owner by default).
- **Everyone else in one line.** With **Show limited damage info** on, as it is by default, they see how
  much damage a creature took but not its HP. Healing can be left out. Switch it off and they see only
  the entries for their own actors.
- **Hidden tokens stay hidden.** Damage to a token players can't see is shown to GMs only.
- **Secret names stay secret.** With **Keep secret names secret** on, as in the picture, a creature whose
  token hides its name appears as "Unknown creature", with no portrait.
- **Secret attackers too.** The source of the damage is named only to players who can see the card it
  came from.

**Reveal To Everyone** and **Make Private** in an entry's menu work as on any message, and **Reset Visibility** puts it
back to what the settings say. **Allow players to undo/redo damage** lets players undo changes to
actors they own.

These settings decide what is *shown*. Foundry sends every chat message's data to every client, so a
player who goes digging in the browser console can still find it.

## Settings

All in **Game Settings → Configure Settings → Simple Damage Log**. Settings that need another one
switched on are greyed out until it is.

<p align="center"><img width="620" src="docs/screenshots/settings.webp" alt="The module's page in Foundry's settings window"></p>

| Setting | Default |
| --- | --- |
| Allow players to view the damage log | On |
| Minimum actor permission | Owner |
| Allow players to undo/redo damage | Off |
| Show limited damage info to players | On |
| Hide healing in the limited damage info | Off |
| Hidden tokens are GM-only | On |
| Keep secret names secret | Off |
| Clamp to max HP | On |
| Clamp to min HP | On |
| Quiet entries | On |
| Don't log rests | Off |
| Show damage types | On |
| Debug logging (per user) | Off |

## For module authors

`game.modules.get("sogrom-simple-damage-log").api`:

| | |
| --- | --- |
| `isEntry(message)` | Whether a chat message is a genuine damage log entry. One whose author couldn't have made the change (a forgery) isn't |
| `entryFor(message)` | A copy of its entry data, or `null` |
| `revert(messageOrId)` | Undo an entry. `false` if already undone or not allowed |
| `reapply(messageOrId)` | Redo an undone entry |

Hooks, each with one payload object:

| Hook | Payload |
| --- | --- |
| `simpleDamageLog.ready` | `{api, version}` |
| `simpleDamageLog.preCreateEntry` | `{actor, data}`. Return `false` to skip the entry; `data` may be edited |
| `simpleDamageLog.entryCreated` | `{actor, message}` |
| `simpleDamageLog.reverted` | `{message, reverted}` |

Entries are ordinary chat messages carrying `flags["sogrom-simple-damage-log"]`, so chat filters can
pick them out.

## Not with the original Damage Log

This module does what cs96and's [Damage Log](https://codeberg.org/cs96and/FoundryVTT-damage-log)
does, for Foundry v14 and D&D 5e only, without the separate tab. Don't run both; every change would
be logged twice. Entries from one aren't read by the other.

## Credits

The battle map in the pictures is by [Czepeku](https://www.czepeku.com/). The tokens are by
[Forgotten Adventures](https://www.forgotten-adventures.net/) and come with the D&D 5e system. Neither is
included in this module.

## License

See [LICENSE](LICENSE).
