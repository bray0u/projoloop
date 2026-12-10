{
  "targets": [
    {
      "target_name": "projoloop_link",
      "sources": ["link.cc"],
      "include_dirs": [
        "vendor/link/include",
        "vendor/asio/include"
      ],
      "defines": [
        "NAPI_VERSION=8",
        "ASIO_STANDALONE=1",
        "ASIO_NO_TYPEID=1",
        "ASIO_VERSION_NAMESPACE=link_asio_1_38_2"
      ],
      "conditions": [
        ["OS=='win'", {
          "defines": [
            "LINK_PLATFORM_WINDOWS=1",
            "INCL_EXTRA_HTON_FUNCTIONS=1",
            "_WIN32_WINNT=0x0601",
            "NOMINMAX",
            "_USE_MATH_DEFINES"
          ],
          "libraries": ["ws2_32.lib", "iphlpapi.lib", "winmm.lib"],
          "msvs_settings": {
            "VCCLCompilerTool": {
              "ExceptionHandling": 1,
              "AdditionalOptions": ["/bigobj"]
            }
          }
        }],
        ["OS=='mac'", {
          "defines": ["LINK_PLATFORM_MACOSX=1"],
          "xcode_settings": {
            "CLANG_CXX_LANGUAGE_STANDARD": "c++17",
            "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
            "MACOSX_DEPLOYMENT_TARGET": "11.0"
          }
        }],
        ["OS=='linux'", {
          "defines": ["LINK_PLATFORM_LINUX=1"],
          "cflags_cc": ["-std=c++17", "-fexceptions"],
          "cflags_cc!": ["-fno-exceptions"],
          "libraries": ["-latomic", "-lpthread"]
        }]
      ]
    }
  ]
}
