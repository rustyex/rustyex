//! Lists audio devices. On macOS it also sets the default devices through CoreAudio.
//! The WKWebView only offers the system default devices to getUserMedia.
//! Linux and Windows list the devices through cpal and cannot switch them.
//! Linux uses ALSA. Windows uses WASAPI.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    pub id: u32,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevices {
    pub inputs: Vec<AudioDevice>,
    pub outputs: Vec<AudioDevice>,
    /// True when rustyex can change the default devices of the system.
    pub can_switch: bool,
}

/// The audio device functions of one platform.
trait AudioBackend {
    /// True when `set_default` can change the system default devices.
    const CAN_SWITCH: bool;
    fn list() -> AudioDevices;
    fn set_default(id: u32, input: bool) -> Result<(), String>;
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{AudioDevice, AudioDevices};
    use std::ffi::c_void;
    use std::os::raw::c_char;

    type OSStatus = i32;
    type CFStringRef = *const c_void;

    #[repr(C)]
    struct PropertyAddress {
        selector: u32,
        scope: u32,
        element: u32,
    }

    #[repr(C)]
    struct AudioBuffer {
        number_channels: u32,
        data_byte_size: u32,
        data: *mut c_void,
    }

    #[link(name = "CoreAudio", kind = "framework")]
    unsafe extern "C" {
        fn AudioObjectGetPropertyDataSize(
            id: u32,
            addr: *const PropertyAddress,
            qualifier_size: u32,
            qualifier: *const c_void,
            size: *mut u32,
        ) -> OSStatus;
        fn AudioObjectGetPropertyData(
            id: u32,
            addr: *const PropertyAddress,
            qualifier_size: u32,
            qualifier: *const c_void,
            size: *mut u32,
            data: *mut c_void,
        ) -> OSStatus;
        fn AudioObjectSetPropertyData(
            id: u32,
            addr: *const PropertyAddress,
            qualifier_size: u32,
            qualifier: *const c_void,
            size: u32,
            data: *const c_void,
        ) -> OSStatus;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFStringGetCString(s: CFStringRef, buf: *mut c_char, size: isize, encoding: u32) -> u8;
        fn CFStringGetLength(s: CFStringRef) -> isize;
        fn CFRelease(cf: *const c_void);
    }

    const SYSTEM_OBJECT: u32 = 1;
    const ELEMENT_MAIN: u32 = 0;
    const UTF8: u32 = 0x0800_0100;
    // Four character codes of CoreAudio.
    const SCOPE_GLOBAL: u32 = u32::from_be_bytes(*b"glob");
    const SCOPE_INPUT: u32 = u32::from_be_bytes(*b"inpt");
    const SCOPE_OUTPUT: u32 = u32::from_be_bytes(*b"outp");
    const HW_DEVICES: u32 = u32::from_be_bytes(*b"dev#");
    const HW_DEFAULT_INPUT: u32 = u32::from_be_bytes(*b"dIn ");
    const HW_DEFAULT_OUTPUT: u32 = u32::from_be_bytes(*b"dOut");
    const OBJECT_NAME: u32 = u32::from_be_bytes(*b"lnam");
    const STREAM_CONFIG: u32 = u32::from_be_bytes(*b"slay");

    fn addr(selector: u32, scope: u32) -> PropertyAddress {
        PropertyAddress {
            selector,
            scope,
            element: ELEMENT_MAIN,
        }
    }

    fn device_ids() -> Vec<u32> {
        let a = addr(HW_DEVICES, SCOPE_GLOBAL);
        let mut size = 0u32;
        // SAFETY: a and size are valid for the call.
        let st = unsafe {
            AudioObjectGetPropertyDataSize(SYSTEM_OBJECT, &a, 0, std::ptr::null(), &mut size)
        };
        if st != 0 || size == 0 {
            return Vec::new();
        }
        let mut ids = vec![0u32; size as usize / 4];
        // SAFETY: ids has room for size bytes.
        let st = unsafe {
            AudioObjectGetPropertyData(
                SYSTEM_OBJECT,
                &a,
                0,
                std::ptr::null(),
                &mut size,
                ids.as_mut_ptr().cast(),
            )
        };
        if st != 0 {
            return Vec::new();
        }
        ids.truncate(size as usize / 4);
        ids
    }

    fn device_name(id: u32) -> String {
        let a = addr(OBJECT_NAME, SCOPE_GLOBAL);
        let mut s: CFStringRef = std::ptr::null();
        let mut size = std::mem::size_of::<CFStringRef>() as u32;
        // SAFETY: s is a pointer sized out value. CoreAudio returns a retained CFString.
        let st = unsafe {
            AudioObjectGetPropertyData(
                id,
                &a,
                0,
                std::ptr::null(),
                &mut size,
                (&mut s as *mut CFStringRef).cast(),
            )
        };
        if st != 0 || s.is_null() {
            return "Unknown device".into();
        }
        // SAFETY: s is a valid CFString that we own. We release it once.
        unsafe {
            let cap = CFStringGetLength(s) * 4 + 1;
            let mut buf = vec![0u8; cap as usize];
            let ok = CFStringGetCString(s, buf.as_mut_ptr().cast(), cap, UTF8) != 0;
            CFRelease(s);
            if ok {
                let end = buf.iter().position(|b| *b == 0).unwrap_or(buf.len());
                String::from_utf8_lossy(&buf[..end]).into_owned()
            } else {
                "Unknown device".into()
            }
        }
    }

    fn channels(id: u32, scope: u32) -> u32 {
        let a = addr(STREAM_CONFIG, scope);
        let mut size = 0u32;
        // SAFETY: a and size are valid for the call.
        let st = unsafe { AudioObjectGetPropertyDataSize(id, &a, 0, std::ptr::null(), &mut size) };
        if st != 0 || size == 0 {
            return 0;
        }
        // Use u64 words so the buffer is aligned for AudioBufferList.
        let mut buf = vec![0u64; (size as usize).div_ceil(8)];
        // SAFETY: buf has room for size bytes.
        let st = unsafe {
            AudioObjectGetPropertyData(
                id,
                &a,
                0,
                std::ptr::null(),
                &mut size,
                buf.as_mut_ptr().cast(),
            )
        };
        if st != 0 || (size as usize) < 4 {
            return 0;
        }
        let base = buf.as_ptr().cast::<u8>();
        // SAFETY: the list is a u32 count, padding, then count AudioBuffer structs, all inside size bytes.
        unsafe {
            let count = *base.cast::<u32>() as usize;
            let first = base.add(8).cast::<AudioBuffer>();
            let max = (size as usize).saturating_sub(8) / std::mem::size_of::<AudioBuffer>();
            (0..count.min(max))
                .map(|i| (*first.add(i)).number_channels)
                .sum()
        }
    }

    fn default_id(selector: u32) -> u32 {
        let a = addr(selector, SCOPE_GLOBAL);
        let mut id = 0u32;
        let mut size = 4u32;
        // SAFETY: id is a 4 byte out value.
        let st = unsafe {
            AudioObjectGetPropertyData(
                SYSTEM_OBJECT,
                &a,
                0,
                std::ptr::null(),
                &mut size,
                (&mut id as *mut u32).cast(),
            )
        };
        if st == 0 { id } else { 0 }
    }

    pub fn list() -> AudioDevices {
        let (din, dout) = (default_id(HW_DEFAULT_INPUT), default_id(HW_DEFAULT_OUTPUT));
        let mut out = AudioDevices::default();
        for id in device_ids() {
            let name = device_name(id);
            if channels(id, SCOPE_INPUT) > 0 {
                out.inputs.push(AudioDevice {
                    id,
                    name: name.clone(),
                    is_default: id == din,
                });
            }
            if channels(id, SCOPE_OUTPUT) > 0 {
                out.outputs.push(AudioDevice {
                    id,
                    name,
                    is_default: id == dout,
                });
            }
        }
        out
    }

    pub fn set_default(id: u32, input: bool) -> Result<(), String> {
        let a = addr(
            if input {
                HW_DEFAULT_INPUT
            } else {
                HW_DEFAULT_OUTPUT
            },
            SCOPE_GLOBAL,
        );
        // SAFETY: id is a 4 byte value that lives through the call.
        let st = unsafe {
            AudioObjectSetPropertyData(
                SYSTEM_OBJECT,
                &a,
                0,
                std::ptr::null(),
                4,
                (&id as *const u32).cast(),
            )
        };
        if st == 0 {
            Ok(())
        } else {
            Err(format!("CoreAudio refused the device change (status {st})"))
        }
    }
}

#[cfg(target_os = "macos")]
struct CoreAudio;

#[cfg(target_os = "macos")]
impl AudioBackend for CoreAudio {
    const CAN_SWITCH: bool = true;
    fn list() -> AudioDevices {
        mac::list()
    }
    fn set_default(id: u32, input: bool) -> Result<(), String> {
        mac::set_default(id, input)
    }
}

/// Lists the devices through cpal. The id is the position in the list.
/// On Linux these are the ALSA devices. With PipeWire or PulseAudio the ALSA plugins of the
/// sound server show up as devices too. On Windows these are the WASAPI endpoints.
#[cfg(any(target_os = "linux", target_os = "windows"))]
mod cpal_backend {
    use super::{AudioBackend, AudioDevice, AudioDevices};
    use cpal::traits::{DeviceTrait, HostTrait};

    pub(super) struct Cpal;

    fn name(device: &cpal::Device) -> Option<String> {
        device.description().ok().map(|d| d.name().to_owned())
    }

    fn collect(
        devices: Option<impl Iterator<Item = cpal::Device>>,
        default: Option<String>,
    ) -> Vec<AudioDevice> {
        let names: Vec<String> = devices
            .map(|it| {
                it.filter_map(|d| name(&d))
                    .filter(|n| !(cfg!(target_os = "linux") && super::is_alsa_noise(n)))
                    .collect()
            })
            .unwrap_or_default();
        super::number_devices(names, default.as_deref())
    }

    impl AudioBackend for Cpal {
        const CAN_SWITCH: bool = false;
        fn list() -> AudioDevices {
            #[cfg(target_os = "windows")]
            super::anchor_wasapi();
            let host = cpal::default_host();
            AudioDevices {
                inputs: collect(
                    host.input_devices().ok(),
                    host.default_input_device().as_ref().and_then(name),
                ),
                outputs: collect(
                    host.output_devices().ok(),
                    host.default_output_device().as_ref().and_then(name),
                ),
                can_switch: false,
            }
        }
        fn set_default(_id: u32, _input: bool) -> Result<(), String> {
            Err(super::NO_SWITCH.into())
        }
    }
}

/// Creates the WASAPI device enumerator of cpal on a thread that never ends.
/// cpal keeps one enumerator for the whole process. It initializes COM for each thread and
/// ends COM when that thread exits. An enumerator from a short lived thread, for example a
/// blocking pool thread, then points to freed memory, and the next caller crashes.
/// Call this before any other cpal call.
#[cfg(target_os = "windows")]
pub(crate) fn anchor_wasapi() {
    use cpal::traits::HostTrait;
    static ANCHOR: std::sync::Once = std::sync::Once::new();
    ANCHOR.call_once(|| {
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        let spawned = std::thread::Builder::new()
            .name("rustyex-wasapi".into())
            .spawn(move || {
                // Asking for the default device creates the enumerator on this thread.
                let _ = cpal::default_host().default_output_device();
                let _ = tx.send(());
                // The thread keeps its COM apartment, and so the enumerator, until the app exits.
                loop {
                    std::thread::park();
                }
            });
        if spawned.is_ok() {
            // A panic in the thread drops tx, so this returns in every case.
            let _ = rx.recv();
        }
    });
}

/// The platforms without an audio backend list nothing.
#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
struct NoAudio;

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
impl AudioBackend for NoAudio {
    const CAN_SWITCH: bool = false;
    fn list() -> AudioDevices {
        AudioDevices::default()
    }
    fn set_default(_id: u32, _input: bool) -> Result<(), String> {
        Err("Changing audio devices is not supported on this system".into())
    }
}

#[cfg(target_os = "macos")]
type Platform = CoreAudio;
#[cfg(any(target_os = "linux", target_os = "windows"))]
type Platform = cpal_backend::Cpal;

/// The error when the system cannot switch devices from rustyex.
#[cfg(any(target_os = "linux", target_os = "windows"))]
const NO_SWITCH: &str = if cfg!(target_os = "windows") {
    "rustyex cannot change the audio devices on Windows. Use the sound settings of the system."
} else {
    "rustyex cannot change the audio devices on Linux. Use the sound settings of the system."
};
#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
type Platform = NoAudio;

/// ALSA plugin and raw hardware names that a user does not pick. Raw hardware is busy while
/// PipeWire or PulseAudio runs. The sound server shows up as "default", "pipewire" or "pulse".
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn is_alsa_noise(name: &str) -> bool {
    const PREFIXES: [&str; 14] = [
        "null", "hw:", "plughw:", "front:", "rear:", "side:", "center_lfe:", "surround", "dmix",
        "dsnoop", "iec958", "hdmi:", "usbstream", "upmix",
    ];
    PREFIXES.iter().any(|p| name.starts_with(p))
}

/// Gives each name its position as id. The first name equal to `default` is the default device.
/// Names that repeat are dropped, because ALSA lists some devices twice.
#[cfg_attr(not(any(target_os = "linux", target_os = "windows")), allow(dead_code))]
fn number_devices(names: Vec<String>, default: Option<&str>) -> Vec<AudioDevice> {
    let mut seen = std::collections::HashSet::new();
    let mut default_taken = false;
    names
        .into_iter()
        .filter(|n| seen.insert(n.clone()))
        .enumerate()
        .map(|(i, name)| {
            let is_default = !default_taken && default == Some(name.as_str());
            default_taken |= is_default;
            AudioDevice {
                id: i as u32,
                name,
                is_default,
            }
        })
        .collect()
}

fn list_devices() -> AudioDevices {
    AudioDevices {
        can_switch: Platform::CAN_SWITCH,
        ..Platform::list()
    }
}

#[tauri::command]
pub fn list_audio_devices() -> AudioDevices {
    list_devices()
}

#[tauri::command]
pub fn set_default_audio_device(id: u32, input: bool) -> Result<(), String> {
    Platform::set_default(id, input)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn listing_is_read_only_and_has_at_most_one_default() {
        let d = list_devices();
        assert!(d.inputs.iter().filter(|x| x.is_default).count() <= 1);
        assert!(d.outputs.iter().filter(|x| x.is_default).count() <= 1);
    }

    #[test]
    fn numbering_drops_repeats_and_marks_one_default() {
        let names = ["pipewire", "default", "pipewire", "pulse"].map(String::from).to_vec();
        let d = number_devices(names, Some("pipewire"));
        assert_eq!(d.len(), 3);
        assert_eq!(d.iter().map(|x| x.id).collect::<Vec<_>>(), vec![0, 1, 2]);
        assert!(d[0].is_default);
        assert_eq!(d.iter().filter(|x| x.is_default).count(), 1);
        assert!(number_devices(vec!["a".into()], None).iter().all(|x| !x.is_default));
    }

    #[test]
    fn alsa_noise_is_recognized() {
        for n in ["hw:0", "plughw:1,0", "null", "dmix", "surround51"] {
            assert!(is_alsa_noise(n), "{n}");
        }
        for n in ["default", "pipewire", "pulse", "Speakers (Realtek Audio)"] {
            assert!(!is_alsa_noise(n), "{n}");
        }
    }

    #[test]
    fn switch_flag_matches_the_platform() {
        assert_eq!(list_devices().can_switch, cfg!(target_os = "macos"));
    }

    #[test]
    fn serializes_camel_case() {
        let d = AudioDevice {
            id: 1,
            name: "x".into(),
            is_default: true,
        };
        assert_eq!(
            serde_json::to_string(&d).unwrap(),
            r#"{"id":1,"name":"x","isDefault":true}"#
        );
    }
}
