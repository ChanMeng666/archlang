# Prepare a part

For someone who draws plans and does not write packages. You need a text editor and the
[playground](https://playground.archlang.uk), or the `archlang` command.

**Outside contributions are not open.** These steps are for parts made inside this repository. There
is no form and no upload.

## What to hand over

1. **One `.arch` file with one `component`.** Start from a copy of
   [parts/wet-room.arch](parts/wet-room.arch). Draw from (0,0), the inner corner of the room, and take the
   clear width and depth as `w` and `d`. A component alone draws nothing: to look at it in the
   playground, paste it into a plan with a room and place it there.
2. **An id on every piece**, such as `furniture id=wc wc at …`. Others need it to hold the piece still.
3. **The comment at the top**: source, author, licence, and where to ask for a correction or a withdrawal.
4. **The facts**: the smallest and largest clear size, the wall with the door, the wet wall if
   there is one, and which pieces can be left out.
5. **One plan that uses the part**, and gives no warning.
6. **At least two wrong inputs**: the part with a wrong size, and the part turned or reflected the
   wrong way. For each, say in one sentence what is wrong.

A maintainer adds the row in `parts.json` and the inputs in `cases.json`, and runs the replay. If
you use the command yourself, `archlang validate your-plan.arch --strict` shows what they will see.

## What to leave out

- A client's plan, an address, a name, a photo or a scan. Draw a made-up room of the same shape.
- Work you do not have the right to share. If the author has not said yes in writing, the part
  stays out.
- A plugin or a script. A part is plan text.

## A private problem is not a contribution

If your own plan gives a warning you do not understand, do not send the plan here. Follow
[CONTRIBUTING.md](../../CONTRIBUTING.md) to report a problem with a small made-up plan, or
send the diagnostic codes alone. Nothing you send with a problem report becomes a part.

## Changing your mind

Ask in the [issue tracker](https://github.com/ChanMeng666/archlang/issues), from the account that
handed the part over. Your name can be taken off, or the part withdrawn. Copies that others already
made stay with them under the licence.
