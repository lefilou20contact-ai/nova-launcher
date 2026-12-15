//! Polls a physical gamepad while a game is running and translates the left stick
//! into OS-level key presses. The game must remain the focused window.
use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use gilrs::{Axis, Gilrs};
use std::{collections::BTreeSet, process::Child, thread, time::Duration};

const DEAD_ZONE: f32 = 0.22;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
enum MappedKey { Letter(char), Left, Right, Up, Down }

impl MappedKey {
    fn enigo_key(self) -> Key {
        match self {
            Self::Letter(value) => Key::Unicode(value),
            Self::Left => Key::LeftArrow,
            Self::Right => Key::RightArrow,
            Self::Up => Key::UpArrow,
            Self::Down => Key::DownArrow,
        }
    }
}

fn mapped_keys(layout: &str, x: f32, y: f32) -> BTreeSet<MappedKey> {
    let (left, right, forward, back) = match layout {
        "wasd" => (MappedKey::Letter('a'), MappedKey::Letter('d'), MappedKey::Letter('w'), MappedKey::Letter('s')),
        "arrows" => (MappedKey::Left, MappedKey::Right, MappedKey::Up, MappedKey::Down),
        _ => (MappedKey::Letter('q'), MappedKey::Letter('d'), MappedKey::Letter('z'), MappedKey::Letter('s')),
    };
    let mut keys = BTreeSet::new();
    if x < -DEAD_ZONE { keys.insert(left); }
    if x > DEAD_ZONE { keys.insert(right); }
    if y < -DEAD_ZONE { keys.insert(forward); }
    if y > DEAD_ZONE { keys.insert(back); }
    keys
}

fn set_pressed(enigo: &mut Enigo, old: &BTreeSet<MappedKey>, new: &BTreeSet<MappedKey>) {
    for key in old.difference(new) {
        let _ = enigo.key(key.enigo_key(), Direction::Release);
    }
    for key in new.difference(old) {
        let _ = enigo.key(key.enigo_key(), Direction::Press);
    }
}

pub fn run_keyboard_mapping(mut child: Child, layout: String) {
    let Ok(mut gilrs) = Gilrs::new() else { return; };
    let Ok(mut enigo) = Enigo::new(&Settings::default()) else { return; };
    let mut pressed = BTreeSet::new();

    loop {
        while gilrs.next_event().is_some() {}
        let mut desired = BTreeSet::new();
        if let Some((id, _)) = gilrs.gamepads().find(|(_, gamepad)| gamepad.is_connected()) {
            let pad = gilrs.gamepad(id);
            let x = pad.value(Axis::LeftStickX);
            let y = pad.value(Axis::LeftStickY);
            desired = mapped_keys(&layout, x, y);
        }
        set_pressed(&mut enigo, &pressed, &desired);
        pressed = desired;

        match child.try_wait() {
            Ok(Some(_)) | Err(_) => break,
            Ok(None) => thread::sleep(Duration::from_millis(16)),
        }
    }
    set_pressed(&mut enigo, &pressed, &BTreeSet::new());
}

#[cfg(test)]
mod tests {
    use super::mapped_keys;
    #[test]
    fn maps_zqsd_and_diagonals() {
        assert_eq!(mapped_keys("zqsd", -1.0, -1.0), [super::MappedKey::Letter('q'), super::MappedKey::Letter('z')].into_iter().collect());
        assert_eq!(mapped_keys("zqsd", 1.0, 1.0), [super::MappedKey::Letter('d'), super::MappedKey::Letter('s')].into_iter().collect());
    }
    #[test]
    fn respects_dead_zone() {
        assert!(mapped_keys("wasd", 0.1, -0.1).is_empty());
    }
}
