# ADR for Dummies: A Cleaner Mobile Bottom Bar

- Status: Proposed
- Date: 2026-12-06

## The problem

The current bottom bar gives the phone screen too many unrelated destinations.
The important actions are not obvious, and trading choices are scattered.

## The new bar

The bar will always read:

1. Overview
2. Portfolio
3. Trade, the large middle button
4. Arkade
5. Menu

Pressing Trade opens a clean chooser for Spot, Leverage trading, Real assets,
and Memecoins. Pressing Menu opens the existing sidebar from the left, where
the user can find every other section and account action.

## What stays the same?

The current fonts, colors, overall style, sidebar, routes, and trading flows
stay in place. This changes how users enter features on mobile, not how their
orders execute.

## How will we keep it safe and easy to use?

The Trade chooser will close when a choice is made, when the user presses
Escape, or when they tap outside it. It will work with keyboard navigation and
screen readers. Every label will be translated in all supported languages.
