// expect: * accept
// source: issue #46: mixed kinds, interface first, empty body
#if X
interface ISplit
#else
codeunit 50100 CSplit
#endif
{
}
