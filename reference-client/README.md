# navicoos-remote-client

> Unmaintained reference. This Python client is kept as the original implementation of the control protocol. It is not linted, tested or built with the rest of the repository; only its Python version is pinned in the root `mise.toml`.

A native macOS remote display and control client for B&G Vulcan/Zeus marine chartplotter displays (and similar Navico devices).

This application establishes a TCP connection to send control packets (mouse clicks, dragging, hardware key presses) to the MFD, and receives an ultra low-latency RTSP video stream mirroring the display.


## Prerequisites

Ensure you have Poetry installed and the required macOS libraries:

```bash
poetry install
```

*Note: You also need `mpv` installed on your system (e.g., `brew install mpv`).*

## Usage

Connect your Mac to the MFD's Wi-Fi network (or wired network), find the IP address of the MFD, and launch the player:

```bash
poetry run navicoos-remote-client <IP_ADDRESS>
```

Optional arguments:
- `--client-id 00:11:22:33:44:55`: Provide your Mac's MAC address to avoid authorization re-prompts on the MFD.
- `--debug`: Enable verbose packet logging.
- `-c`, `-r`: Override remotecontrol/RTSP ports if necessary.

When connecting to an MFD for the first time, you must tap **Accept** on the physical MFD screen to authorize the connection.

## Keyboard Controls

The MFD's physical hardware buttons are mapped to your Mac's keyboard:

| Mac Key | MFD Hardware Button |
|---------|---------------------|
| `Esc` | Pages |
| `m` | Menu |
| `Up Arrow` | Zoom In |
| `Down Arrow` | Zoom Out |
| `p` | Power |
| `Enter` | Enter |
| `c` | Cancel |
| `o` | MOB |
| `g` | Goto |
| `a` | Mark |
| `w` | WheelKey |
| `q` | *Quit Client* |

---

## Protocol

See [docs/reference](../docs/reference/README.md).

## Acknowledgements

This project is a native macOS Cocoa rewrite and continuation based on the original [BanGPlayer](https://github.com/htool/BanGPlayer) by [htool](https://github.com/htool).

## License

This project is licensed under the MIT License.
