//! Transfer hook for the tests. Accepts a transfer with the usual 5 accounts, and refuses it when
//! the mint lists an extra account. So one program serves as a good hook and as a hostile one.
#![no_std]
#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *mut u8) -> u64 {
    // The input starts with the number of accounts.
    if *(input as *const u64) > 5 { 1 } else { 0 }
}
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}
