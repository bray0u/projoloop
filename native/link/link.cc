#include <ableton/Link.hpp>
#include <node_api.h>


namespace {

ableton::Link* link = nullptr;

ableton::Link& session() {
  if (!link) link = new ableton::Link(120.0);
  return *link;
}

bool ok(napi_env env, napi_status status) {
  if (status == napi_ok) return true;
  napi_throw_error(env, nullptr, "Link: a Node-API call failed");
  return false;
}

napi_value number(napi_env env, double value) {
  napi_value out = nullptr;
  napi_create_double(env, value, &out);
  return out;
}

napi_value Enable(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value args[1];
  if (!ok(env, napi_get_cb_info(env, info, &count, args, nullptr, nullptr))) {
    return nullptr;
  }
  bool on = false;
  if (count < 1 || napi_get_value_bool(env, args[0], &on) != napi_ok) {
    napi_throw_type_error(env, nullptr, "Link: enable takes a boolean");
    return nullptr;
  }
  session().enable(on);
  return nullptr;
}

napi_value Read(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value args[1];
  if (!ok(env, napi_get_cb_info(env, info, &count, args, nullptr, nullptr))) {
    return nullptr;
  }
  double quantum = 0;
  if (count < 1 || napi_get_value_double(env, args[0], &quantum) != napi_ok ||
      !(quantum > 0)) {
    napi_throw_type_error(env, nullptr, "Link: read takes a quantum above 0");
    return nullptr;
  }
  auto& link = session();
  const auto now = link.clock().micros();
  const auto state = link.captureAppSessionState();
  napi_value out = nullptr;
  if (!ok(env, napi_create_object(env, &out))) return nullptr;
  napi_set_named_property(env, out, "peers",
                          number(env, static_cast<double>(link.numPeers())));
  napi_set_named_property(env, out, "tempo", number(env, state.tempo()));
  napi_set_named_property(env, out, "phase",
                          number(env, state.phaseAtTime(now, quantum)));
  return out;
}

void Cleanup(void*) {
  delete link;
  link = nullptr;
}

napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor methods[] = {
      {"enable", nullptr, Enable, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"read", nullptr, Read, nullptr, nullptr, nullptr, napi_default,
       nullptr},
  };
  napi_define_properties(env, exports, 2, methods);
  napi_add_env_cleanup_hook(env, Cleanup, nullptr);
  return exports;
}

}

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
