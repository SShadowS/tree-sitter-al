// expect: * accept
// source: deferred item 119: alc accepts, the parser ERRORs
#if A
interface "I" {
#else
interface "J" {
#endif
    procedure P();
}
