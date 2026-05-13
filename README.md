# Video Loop Parts

<img src="icons/icon-48.png" alt="Extension icon" />

Create and replay named loops for any section of a supported video page — great for practicing music, revisiting a key moment, or studying a clip.


![Screenshot](imgs/loopParts1.png)


## Features

- Set loop start and end points with buttons or keyboard shortcuts
- Fine-tune positions with sliders
- Save multiple named loops per video
- Duplicate/copy saved loops
- Jump to a loop start without activating loop playback
- Global playback speed control (0.25x – 2x)
- Draggable panel overlay on video pages
- Reset the dragged panel position from the popup
- Panel is off by default and can be enabled per video from the extension popup
- Manage enabled videos from the settings page with search, delete per video, or delete all
- The dragged panel position and enabled videos are remembered locally

## How panel visibility works

The panel does not automatically show on every YouTube video.

Open a YouTube video, click the extension icon, then enable **Enable panel for this video**.

That video will remember the panel setting. Other videos stay clean unless you enable the panel for them too.

To move the panel, drag its header. If the panel position becomes awkward, open the extension popup and click **Reset panel position**.

To manage all videos where the panel is enabled, open the popup and click **Manage enabled videos**.

## Loop buttons

| Button | Action |
|---|---|
| `▶` | Play and repeat the loop |
| `Start` | Jump to the loop start without activating loop playback |
| `Copy` | Duplicate the loop |
| `Edit` | Load the loop into the editor |
| `×` | Delete the loop |

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `A` | Set start |
| `B` | Set end |
| `S` | Save loop |
| `Esc` | Cancel edit / stop loop |

Keyboard shortcuts only run while the Video Loop Parts panel is visible and you are not typing in an input field.

## Privacy

Video Loop Parts stores saved loop names, start and end timestamps, playback speed, enabled video IDs, video titles for the enabled-video settings page, and panel position locally in your browser using extension storage.

The extension does not send your video IDs, loop data, watch history, settings, or any other data to external servers.

## popup
![Screenshot](imgs/loopParts2.png)

## settings
![Screenshot](imgs/loopParts3.png)
