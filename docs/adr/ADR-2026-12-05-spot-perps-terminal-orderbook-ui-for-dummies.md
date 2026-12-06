# ADR for Dummies: Making Spot and Perps Feel Like Real Trading Screens

- Status: Accepted
- Date: 2026-12-05

## What is wrong today?

Spot and Perps work, but the screens feel more like a set of cards than a
trading terminal. Perps already has a useful chart. The missing pieces are a
clear market header, an order book, better spacing around the order ticket, and
a layout that works on smaller screens.

## What are we choosing?

We will make Spot and Perps use the same terminal layout language:

- market information at the top;
- a larger, cleaner chart;
- a real order book showing live bids, asks, spread, and depth;
- orders, trades, and positions below;
- the buy/sell ticket kept easy to find and use.

Spot and Perps will share the visual pieces, but each will use its own real data
source. We will not manufacture fake order-book rows from a price ticker.

The current font, black background, white surfaces, and green/red meaning will
stay. This is a refinement of the existing product identity, not a new theme.

## What happens on phones?

The screen will not squeeze everything into tiny columns. Chart, order book,
trades, and order entry will become easy-to-open sections, with the main action
always reachable.

## What could slow this down?

The interface can only show a genuine order book if the backend provides depth
data. If Spot does not have that feed yet, we will show a clear unavailable or
loading state instead of pretending that liquidity exists. The terminal can be
prepared for the feed, but the data contract must be real before it is labelled
live.

## How will we know it is done?

We will test the book calculations and empty/error states, check the controls
with a keyboard, test desktop/tablet/mobile layouts, and run the full project
quality checks before delivery.
