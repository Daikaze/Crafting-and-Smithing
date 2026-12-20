# Crafting-and-Smithing

**Averis — Artisan & Durability 1.2.0** combines crafting, gathering, cooking, enchanting, NPC services and equipment wear in one Foundry VTT module.

Requires Foundry VTT 14 (build 367 or later in the 14 series) and D&D5e 6.1.2.

## Installation

In Foundry Setup, open **Add-on Modules → Install Module**. Paste this address into **Manifest URL** and select **Install**.

```text
https://raw.githubusercontent.com/Daikaze/Crafting-and-Smithing/main/module.json
```

[Download the module ZIP](https://raw.githubusercontent.com/Daikaze/Crafting-and-Smithing/main/dist/averis-artisan-system-1.2.0.zip) · [Инструкции и проверки на български](README-BG.md)

Back up your world before upgrading. Disable the separate Averis Durability System. This module keeps the original Artisan ID `averis-artisan-system` and uses its existing GM journal. If you have the old Artisan installed, move its folder outside Data/modules with Foundry stopped before using the new manifest. Keep the world journal in place. Enable the combined module in **Manage Modules**.

For manual installation, extract the ZIP directly into `Data/modules/averis-artisan-system/`. The archive contains module.json at its root. Future updates use the manifest above.

## Equipment

Open **Artisan → Durability** from a character sheet. GMs can select an actor, enable tracking on individual items, repair equipment and resynchronize AC effects. Players can inspect tracked gear on characters they own.

## Checks

The two original test suites are included in this repository. Run `node --test tests/*.test.mjs durability/tests/*.test.mjs` with Node.js 24. The 1.2.0 build was also checked in a simulated Foundry environment. Live multiplayer testing remains outstanding.

ZIP SHA-256 `8cd9a8e1ce2ef5ecc48055de9aa35c3506688072b673b4d52387805ce32485dd`
